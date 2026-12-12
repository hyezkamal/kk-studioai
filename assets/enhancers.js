(() => {
"use strict";

const $ = id => document.getElementById(id);

/* =====================================
   PHOTO ENHANCER
===================================== */

const photoFile = $("photoFile");

if (photoFile) {

const canvas = $("photoPreview");
const ctx = canvas.getContext("2d", {
  willReadFrequently:true
});

const editor = $("photoEditor");
const status = $("photoStatus");
const download = $("photoDownload");
const placeholder = $("photoPlaceholder");

const photoIds = [
  "photoBrightness",
  "photoContrast",
  "photoSaturation",
  "photoWarmth",
  "photoSharpness",
  "photoVibrance",
  "photoHighlights",
  "photoShadows"
];

const photoDefaults = {
  photoBrightness:100,
  photoContrast:100,
  photoSaturation:100,
  photoWarmth:0,
  photoSharpness:0,
  photoVibrance:0,
  photoHighlights:0,
  photoShadows:0
};

const presets = {

custom:photoDefaults,

auto:{
  photoBrightness:106,
  photoContrast:110,
  photoSaturation:108,
  photoWarmth:3,
  photoSharpness:22,
  photoVibrance:15,
  photoHighlights:12,
  photoShadows:18
},

natural:{
  photoBrightness:103,
  photoContrast:105,
  photoSaturation:104,
  photoWarmth:2,
  photoSharpness:15,
  photoVibrance:8,
  photoHighlights:5,
  photoShadows:10
},

vivid:{
  photoBrightness:105,
  photoContrast:115,
  photoSaturation:128,
  photoWarmth:0,
  photoSharpness:25,
  photoVibrance:35,
  photoHighlights:8,
  photoShadows:12
},

portrait:{
  photoBrightness:106,
  photoContrast:104,
  photoSaturation:105,
  photoWarmth:5,
  photoSharpness:12,
  photoVibrance:12,
  photoHighlights:8,
  photoShadows:15
},

bright:{
  photoBrightness:115,
  photoContrast:105,
  photoSaturation:108,
  photoWarmth:0,
  photoSharpness:15,
  photoVibrance:12,
  photoHighlights:-12,
  photoShadows:25
},

warm:{
  photoBrightness:104,
  photoContrast:106,
  photoSaturation:108,
  photoWarmth:22,
  photoSharpness:12,
  photoVibrance:10,
  photoHighlights:5,
  photoShadows:10
}

};

let photoImage = null;
let photoURL = null;
let photoDownloadURL = null;
let photoBeforeMode = false;
let photoFrame = null;
let photoProcessing = false;

let originalWidth = 0;
let originalHeight = 0;

const MAX_PREVIEW_SIDE = 1500;
const MAX_EXPORT_SIDE = 3000;

function photoValues(){

const values = {};

photoIds.forEach(id => {
  values[id] = Number($(id).value);
});

return values;

}

function photoUpdateLabels(){

photoIds.forEach(id => {

  const output = $(id + "Value");
  if (!output) return;

  const value = Number($(id).value);

  output.textContent =
    ["photoBrightness","photoContrast","photoSaturation"].includes(id)
    ? value + "%"
    : (value > 0 ? "+" : "") + value;

});

}

function photoSet(values){

photoIds.forEach(id => {

  if (values[id] !== undefined) {
    $(id).value = values[id];
  }

});

photoBeforeMode = false;

$("photoBefore").textContent = "Show Original";

photoScheduleRender();

}

function photoDrawOriginal(){

if (!photoImage) return;

ctx.clearRect(0,0,canvas.width,canvas.height);

ctx.drawImage(
  photoImage,
  0,
  0,
  canvas.width,
  canvas.height
);

}

function clamp(value){

return Math.max(0,Math.min(255,value));

}

function photoRender(){

if (!photoImage || photoProcessing) return;

photoProcessing = true;

photoUpdateLabels();

photoDrawOriginal();

if (photoBeforeMode){

  photoProcessing = false;
  return;

}

const values = photoValues();

const imageData = ctx.getImageData(
  0,
  0,
  canvas.width,
  canvas.height
);

const data = imageData.data;

const brightness = values.photoBrightness / 100;
const contrast = values.photoContrast / 100;
const saturation = values.photoSaturation / 100;

const warmth = values.photoWarmth;
const sharpness = values.photoSharpness / 100;
const vibrance = values.photoVibrance / 100;
const highlights = values.photoHighlights / 100;
const shadows = values.photoShadows / 100;

const contrastFactor = contrast * (259 / 255) * 255;
const contrastOffset = 128 * (1 - contrastFactor / 255);

let blurred = null;

if (sharpness > 0){

  const temp = document.createElement("canvas");

  temp.width = canvas.width;
  temp.height = canvas.height;

  const tctx = temp.getContext("2d",{
    willReadFrequently:true
  });

  tctx.filter = "blur(1px)";

  tctx.drawImage(
    photoImage,
    0,
    0,
    canvas.width,
    canvas.height
  );

  tctx.filter = "none";

  blurred = tctx.getImageData(
    0,
    0,
    canvas.width,
    canvas.height
  ).data;

}

for(let i=0;i<data.length;i+=4){

  let r = data[i];
  let g = data[i+1];
  let b = data[i+2];

  if(blurred && sharpness > 0){

    r += (r - blurred[i]) * sharpness * 1.8;
    g += (g - blurred[i+1]) * sharpness * 1.8;
    b += (b - blurred[i+2]) * sharpness * 1.8;

  }

  r *= brightness;
  g *= brightness;
  b *= brightness;

  r = r * contrastFactor / 255 + contrastOffset;
  g = g * contrastFactor / 255 + contrastOffset;
  b = b * contrastFactor / 255 + contrastOffset;

  const gray =
    0.299*r +
    0.587*g +
    0.114*b;

  const max = Math.max(r,g,b);
  const min = Math.min(r,g,b);

  const currentSaturation =
    max === 0 ? 0 : (max-min)/max;

  const vibranceBoost =
    1 + vibrance*(1-currentSaturation);

  const sat = saturation*vibranceBoost;

  r = gray+(r-gray)*sat;
  g = gray+(g-gray)*sat;
  b = gray+(b-gray)*sat;

  r += warmth*0.65;
  b -= warmth*0.65;

  const luminance = (r+g+b)/3;

  const shadowAmount = 1-luminance/255;
  const highlightAmount = luminance/255;

  const change =
    shadows*85*shadowAmount*shadowAmount -
    highlights*85*highlightAmount*highlightAmount;

  data[i] = clamp(r+change);
  data[i+1] = clamp(g+change);
  data[i+2] = clamp(b+change);

}

ctx.putImageData(imageData,0,0);

photoProcessing = false;

}

function photoScheduleRender(){

if(photoFrame !== null){

  cancelAnimationFrame(photoFrame);

}

photoFrame = requestAnimationFrame(() => {

  photoFrame = null;

  photoRender();

});

}

/* IMAGE UPLOAD */

photoFile.addEventListener("change",()=>{

const file = photoFile.files[0];

if(!file) return;

if(!file.type.startsWith("image/")){

  status.textContent = "Please choose a valid image.";

  return;

}

if(file.size > 30*1024*1024){

  status.textContent = "Please choose an image smaller than 30 MB.";

  photoFile.value = "";

  return;

}

if(photoURL){

  URL.revokeObjectURL(photoURL);

}

if(photoDownloadURL){

  URL.revokeObjectURL(photoDownloadURL);

}

download.hidden = true;

photoURL = URL.createObjectURL(file);

photoImage = new Image();

status.textContent = "Loading your photo...";

photoImage.onload = ()=>{

  originalWidth = photoImage.naturalWidth;
  originalHeight = photoImage.naturalHeight;

  const scale = Math.min(
    1,
    MAX_PREVIEW_SIDE /
    Math.max(originalWidth,originalHeight)
  );

  canvas.width = Math.max(1,Math.round(originalWidth*scale));
  canvas.height = Math.max(1,Math.round(originalHeight*scale));

  editor.hidden = false;
  canvas.hidden = false;

  if(placeholder){
    placeholder.hidden = true;
  }

  $("photoPreset").value = "custom";

  photoSet(photoDefaults);

  status.textContent =
    "Photo ready. Adjust the settings or choose a preset.";

};

photoImage.onerror = ()=>{

  status.textContent =
    "Could not load this image. Try another photo.";

};

photoImage.src = photoURL;

});

/* SLIDER CONTROLS */

photoIds.forEach(id=>{

$(id).addEventListener("input",()=>{

  $("photoPreset").value = "custom";

  photoBeforeMode = false;

  $("photoBefore").textContent = "Show Original";

  photoUpdateLabels();

  photoScheduleRender();

},{passive:true});

});

/* AUTO IMPROVE */

$("photoAuto").addEventListener("click",()=>{

photoSet(presets.auto);

$("photoPreset").value = "auto";

status.textContent = "Auto Improve applied.";

});

/* PRESETS */

$("photoPreset").addEventListener("change",()=>{

const selected = $("photoPreset").value;

photoSet(presets[selected] || photoDefaults);

status.textContent =
  selected === "custom"
  ? "Custom editing selected."
  : "Preset applied successfully.";

});

/* ORIGINAL / ENHANCED */

$("photoBefore").addEventListener("click",()=>{

photoBeforeMode = !photoBeforeMode;

$("photoBefore").textContent =
  photoBeforeMode
  ? "Show Enhanced"
  : "Show Original";

photoScheduleRender();

});

/* RESET */

$("photoReset").addEventListener("click",()=>{

$("photoPreset").value = "custom";

photoSet(photoDefaults);

status.textContent = "Settings reset.";

});

/* DOWNLOAD */

$("photoSave").addEventListener("click",()=>{

if(!photoImage){

  status.textContent = "Please choose a photo first.";

  return;

}

if(photoProcessing){

  status.textContent = "Please wait for the preview to finish.";

  return;

}

if(photoFrame !== null){

  cancelAnimationFrame(photoFrame);
  photoFrame = null;

}

const wasBefore = photoBeforeMode;

photoBeforeMode = false;

const oldWidth = canvas.width;
const oldHeight = canvas.height;

const scale = Math.min(
  1,
  MAX_EXPORT_SIDE /
  Math.max(originalWidth,originalHeight)
);

const exportWidth = Math.max(1,Math.round(originalWidth*scale));
const exportHeight = Math.max(1,Math.round(originalHeight*scale));

canvas.width = exportWidth;
canvas.height = exportHeight;

photoRender();

const format = $("photoFormat").value;

const extension =
  format === "image/png" ? "png" :
  format === "image/webp" ? "webp" : "jpg";

status.textContent = "Preparing enhanced photo...";

canvas.toBlob(blob=>{

  if(!blob){

    status.textContent = "Export failed. Please try another format.";

    canvas.width = oldWidth;
    canvas.height = oldHeight;

    photoBeforeMode = wasBefore;

    photoScheduleRender();

    return;

  }

  if(photoDownloadURL){

    URL.revokeObjectURL(photoDownloadURL);

  }

  photoDownloadURL = URL.createObjectURL(blob);

  download.href = photoDownloadURL;

  download.download =
    "kk-studio-enhanced." + extension;

  download.hidden = false;

  status.textContent =
    "Enhanced photo is ready to download.";

  canvas.width = oldWidth;
  canvas.height = oldHeight;

  photoBeforeMode = false;

  photoScheduleRender();

},format,0.94);

});

/* CLEANUP */

window.addEventListener("beforeunload",()=>{

if(photoURL){
  URL.revokeObjectURL(photoURL);
}

if(photoDownloadURL){
  URL.revokeObjectURL(photoDownloadURL);
}

if(photoFrame !== null){
  cancelAnimationFrame(photoFrame);
}

});

}
  /* =====================================
   VIDEO ENHANCER
===================================== */

const videoFile = $("videoFile");

if(videoFile){

const video = $("videoPreview");
const canvas = $("videoCanvas");

const ctx = canvas.getContext("2d",{
  willReadFrequently:true
});

const editor = $("videoEditor");
const status = $("videoStatus");
const exportButton = $("videoExport");
const download = $("videoDownload");

const videoIds = [
  "videoBrightness",
  "videoContrast",
  "videoSaturation",
  "videoWarmth",
  "videoHighlights",
  "videoShadows"
];

const videoDefaults = {
  videoBrightness:100,
  videoContrast:100,
  videoSaturation:100,
  videoWarmth:0,
  videoHighlights:0,
  videoShadows:0
};

const videoAutoSettings = {
  videoBrightness:108,
  videoContrast:112,
  videoSaturation:112,
  videoWarmth:5,
  videoHighlights:12,
  videoShadows:20
};

let videoURL = null;
let videoDownloadURL = null;

let recording = false;
let recorder = null;
let chunks = [];
let animationId = null;
let videoBeforeMode = false;
let outputStream = null;

function videoUpdateLabels(){

videoIds.forEach(id=>{

  const output = $(id+"Value");

  if(!output) return;

  const value = Number($(id).value);

  output.textContent =
    ["videoBrightness","videoContrast","videoSaturation"].includes(id)
    ? value+"%"
    : (value>0?"+":"")+value;

});

}

function videoFilter(original=false){

if(original) return "none";

const brightness = Number($("videoBrightness").value);
const contrast = Number($("videoContrast").value);
const saturation = Number($("videoSaturation").value);
const warmth = Number($("videoWarmth").value);

return `
brightness(${brightness}%)
contrast(${contrast}%)
saturate(${saturation}%)
sepia(${Math.abs(warmth)*0.35}%)
`;

}

function videoUpdatePreview(){

videoUpdateLabels();

video.style.filter = videoFilter(videoBeforeMode);

$("videoBefore").textContent =
  videoBeforeMode
  ? "Show Enhanced"
  : "Show Original";

}

function videoDrawFrame(){

if(!video.videoWidth || !video.videoHeight) return;

const original = videoBeforeMode && !recording;

const brightness = original
  ? 100
  : Number($("videoBrightness").value);

const contrast = original
  ? 100
  : Number($("videoContrast").value);

const saturation = original
  ? 100
  : Number($("videoSaturation").value);

const warmth = original
  ? 0
  : Number($("videoWarmth").value);

const highlights = original
  ? 0
  : Number($("videoHighlights").value)/100;

const shadows = original
  ? 0
  : Number($("videoShadows").value)/100;

ctx.filter =
  `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) sepia(${Math.abs(warmth)*0.35}%)`;

ctx.drawImage(video,0,0,canvas.width,canvas.height);

ctx.filter = "none";

if(warmth<0 || highlights!==0 || shadows!==0){

  const frame = ctx.getImageData(
    0,0,canvas.width,canvas.height
  );

  const data = frame.data;

  for(let i=0;i<data.length;i+=4){

    let r = data[i];
    let g = data[i+1];
    let b = data[i+2];

    if(warmth<0){

      r += warmth*0.35;
      b -= warmth*0.35;

    }

    const lum = (r+g+b)/3;

    const shadow = 1-lum/255;
    const highlight = lum/255;

    const change =
      shadows*65*shadow*shadow -
      highlights*65*highlight*highlight;

    data[i] = Math.max(0,Math.min(255,r+change));
    data[i+1] = Math.max(0,Math.min(255,g+change));
    data[i+2] = Math.max(0,Math.min(255,b+change));

  }

  ctx.putImageData(frame,0,0);

}

}

function videoLoop(){

if(!recording) return;

videoDrawFrame();

if(video.ended){

  stopRecording();

  return;

}

animationId = requestAnimationFrame(videoLoop);

}

function stopRecording(){

if(!recording) return;

recording = false;

if(animationId !== null){

  cancelAnimationFrame(animationId);
  animationId = null;

}

if(recorder && recorder.state!=="inactive"){

  recorder.stop();

}

}

/* VIDEO UPLOAD */

videoFile.addEventListener("change",()=>{

const file = videoFile.files[0];

if(!file) return;

if(!file.type.startsWith("video/")){

  status.textContent = "Please choose a valid video.";

  return;

}

if(videoURL){

  URL.revokeObjectURL(videoURL);

}

if(videoDownloadURL){

  URL.revokeObjectURL(videoDownloadURL);

}

download.hidden = true;

videoURL = URL.createObjectURL(file);

video.src = videoURL;

video.hidden = false;

video.onloadedmetadata = ()=>{

  editor.hidden = false;

  videoIds.forEach(id=>{

    $(id).value = videoDefaults[id];

  });

  videoBeforeMode = false;

  videoUpdatePreview();

  status.textContent =
    "Video ready. Adjust settings or use Auto Improve.";

};

video.onerror = ()=>{

  status.textContent =
    "This video format could not be opened by your browser.";

};

});

/* VIDEO SLIDERS */

videoIds.forEach(id=>{

$(id).addEventListener("input",()=>{

  videoBeforeMode = false;

  videoUpdatePreview();

},{passive:true});

});

/* AUTO IMPROVE */

$("videoAuto").addEventListener("click",()=>{

videoIds.forEach(id=>{

  $(id).value = videoAutoSettings[id];

});

videoBeforeMode = false;

videoUpdatePreview();

status.textContent =
  "Auto Improve applied. You can adjust the settings manually.";

});

/* ORIGINAL */

$("videoBefore").addEventListener("click",()=>{

videoBeforeMode = !videoBeforeMode;

videoUpdatePreview();

});

/* RESET */

$("videoReset").addEventListener("click",()=>{

videoIds.forEach(id=>{

  $(id).value = videoDefaults[id];

});

videoBeforeMode = false;

videoUpdatePreview();

status.textContent = "Video settings reset.";

});

/* VIDEO EXPORT */

exportButton.addEventListener("click",async()=>{

if(!video.videoWidth || !video.videoHeight){

  status.textContent = "Please load a video first.";

  return;

}

if(!window.MediaRecorder || !canvas.captureStream){

  status.textContent =
    "Video export is not supported by this browser.";

  return;

}

if(recording) return;

const maxWidth = 1280;

const scale = Math.min(
  1,
  maxWidth/video.videoWidth
);

canvas.width = Math.round(video.videoWidth*scale);
canvas.height = Math.round(video.videoHeight*scale);

videoBeforeMode = false;

videoUpdatePreview();

try{

  video.pause();

  video.currentTime = 0;

  await new Promise((resolve,reject)=>{

    if(video.readyState>=2 && video.currentTime===0){

      resolve();

      return;

    }

    video.addEventListener("seeked",resolve,{once:true});

    video.addEventListener("error",reject,{once:true});

  });

  videoDrawFrame();

  const videoStream = canvas.captureStream(30);

  const tracks = [
    ...videoStream.getVideoTracks()
  ];

  if(typeof video.captureStream==="function"){

    try{

      const sourceStream = video.captureStream();

      sourceStream.getAudioTracks().forEach(track=>{

        tracks.push(track);

      });

    }catch(error){

      console.warn("Original audio unavailable:",error);

    }

  }

  outputStream = new MediaStream(tracks);

  const mimeTypes = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];

  const mimeType = mimeTypes.find(type=>
    MediaRecorder.isTypeSupported(type)
  );

  if(!mimeType){

    outputStream.getTracks().forEach(track=>track.stop());

    outputStream = null;

    status.textContent =
      "This browser does not support WebM video export.";

    return;

  }

  chunks = [];

  recorder = new MediaRecorder(
    outputStream,
    {mimeType}
  );

  recorder.ondataavailable = event=>{

    if(event.data && event.data.size){

      chunks.push(event.data);

    }

  };

  recorder.onerror = ()=>{

    status.textContent =
      "Video export failed. Try a shorter video.";

  };

  recorder.onstop = ()=>{

    if(outputStream){

      outputStream.getTracks().forEach(track=>track.stop());

      outputStream = null;

    }

    video.pause();

    exportButton.disabled = false;

    exportButton.textContent = "Process & Export Video";

    if(!chunks.length){

      status.textContent =
        "No video data was created. Please try again.";

      return;

    }

    const blob = new Blob(chunks,{
      type:mimeType
    });

    if(videoDownloadURL){

      URL.revokeObjectURL(videoDownloadURL);

    }

    videoDownloadURL = URL.createObjectURL(blob);

    download.href = videoDownloadURL;

    download.download = "kk-studio-enhanced.webm";

    download.hidden = false;

    status.textContent =
      "Enhanced video is ready. Download the WebM file.";

  };

  recorder.start(1000);

  recording = true;

  exportButton.disabled = true;

  exportButton.textContent = "Processing Video...";

  status.textContent =
    "Processing video. Keep this page open until export finishes.";

  await video.play();

  videoLoop();

}catch(error){

  console.error("Video export error:",error);

  if(recording){

    stopRecording();

  }

  exportButton.disabled = false;

  exportButton.textContent = "Process & Export Video";

  status.textContent =
    "Could not start video processing. Try again.";

}

});

/* VIDEO END */

video.addEventListener("ended",()=>{

if(recording){

  stopRecording();

}

});

/* CLEANUP */

window.addEventListener("beforeunload",()=>{

if(videoURL){

  URL.revokeObjectURL(videoURL);

}

if(videoDownloadURL){

  URL.revokeObjectURL(videoDownloadURL);

}

if(recording){

  stopRecording();

}

if(outputStream){

  outputStream.getTracks().forEach(track=>track.stop());

}

});

}

})();
