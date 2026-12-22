(() => {
"use strict";

const $ = id => document.getElementById(id);

/* =====================================
   PHOTO ENHANCER
===================================== */
const photoFile = $("photoFile");

if (photoFile) {

const canvas = $("photoPreview");
const ctx = canvas.getContext("2d", { willReadFrequently:true });
const editor = $("photoEditor");
const status = $("photoStatus");
const download = $("photoDownload");
const placeholder = $("photoPlaceholder");

const photoIds = [
  "photoBrightness","photoContrast","photoSaturation","photoWarmth",
  "photoSharpness","photoVibrance","photoHighlights","photoShadows"
];

const photoDefaults = {
  photoBrightness:100, photoContrast:100, photoSaturation:100, photoWarmth:0,
  photoSharpness:0, photoVibrance:0, photoHighlights:0, photoShadows:0
};

const presets = {
custom:photoDefaults,
auto:{
  photoBrightness:106, photoContrast:110, photoSaturation:108, photoWarmth:3,
  photoSharpness:22, photoVibrance:15, photoHighlights:12, photoShadows:18
},
natural:{
  photoBrightness:103, photoContrast:105, photoSaturation:104, photoWarmth:2,
  photoSharpness:15, photoVibrance:8, photoHighlights:5, photoShadows:10
},
vivid:{
  photoBrightness:105, photoContrast:115, photoSaturation:128, photoWarmth:0,
  photoSharpness:25, photoVibrance:35, photoHighlights:8, photoShadows:12
},
portrait:{
  photoBrightness:106, photoContrast:104, photoSaturation:105, photoWarmth:5,
  photoSharpness:12, photoVibrance:12, photoHighlights:8, photoShadows:15
},
bright:{
  photoBrightness:115, photoContrast:105, photoSaturation:108, photoWarmth:0,
  photoSharpness:15, photoVibrance:12, photoHighlights:-12, photoShadows:25
},
warm:{
  photoBrightness:104, photoContrast:106, photoSaturation:108, photoWarmth:22,
  photoSharpness:12, photoVibrance:10, photoHighlights:5, photoShadows:10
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
ctx.drawImage(photoImage,0,0,canvas.width,canvas.height);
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
const imageData = ctx.getImageData(0,0,canvas.width,canvas.height);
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
  const tctx = temp.getContext("2d",{ willReadFrequently:true });
  tctx.filter = "blur(1px)";
  tctx.drawImage(photoImage,0,0,canvas.width,canvas.height);
  tctx.filter = "none";
  blurred = tctx.getImageData(0,0,canvas.width,canvas.height).data;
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

  const gray = 0.299*r + 0.587*g + 0.114*b;
  const max = Math.max(r,g,b);
  const min = Math.min(r,g,b);
  const currentSaturation = max === 0 ? 0 : (max-min)/max;
  const vibranceBoost = 1 + vibrance*(1-currentSaturation);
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
  const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(originalWidth,originalHeight));
  canvas.width = Math.max(1,Math.round(originalWidth*scale));
  canvas.height = Math.max(1,Math.round(originalHeight*scale));
  editor.hidden = false;
  canvas.hidden = false;
  if(placeholder){
    placeholder.hidden = true;
  }
  $("photoPreset").value = "custom";
  photoSet(photoDefaults);
  status.textContent = "Photo ready. Adjust the settings or choose a preset.";
};

photoImage.onerror = ()=>{
  status.textContent = "Could not load this image. Try another photo.";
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
$("photoBefore").textContent = photoBeforeMode ? "Show Enhanced" : "Show Original";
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
const scale = Math.min(1, MAX_EXPORT_SIDE / Math.max(originalWidth,originalHeight));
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
  download.download = "kk-studio-enhanced." + extension;
  download.hidden = false;
  status.textContent = "Enhanced photo is ready to download.";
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

if (videoFile) {

const video = $("videoPreview");
const canvas = $("videoCanvas");
const status = $("videoStatus");
const exportButton = $("videoExport");
const download = $("videoDownload");

const names = ["Brightness","Contrast","Saturation","Warmth","Highlights","Shadows"];
const defaults = [100,100,100,0,0,0];
const auto = [108,112,112,5,12,20];
const slider = n => $("video" + n);

let videoURL, downloadURL, recorder, audioCtx, audioOut;
let before = false, busy = false;

video.after(canvas);
canvas.className = "video-preview";
canvas.hidden = false;
canvas.style.marginTop = "8px";

const gl = canvas.getContext("webgl");

if (!gl) {
  status.textContent = "Is browser mein WebGL support nahi hai.";
  return;
}

function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

const program = gl.createProgram();
gl.attachShader(program, shader(gl.VERTEX_SHADER, `
attribute vec2 p;
varying vec2 uv;
void main(){
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform float b, c, s, w, h, d;
void main(){
  vec3 col = texture2D(tex, uv).rgb * b;
  col = (col - 0.5) * c + 0.5;
  float g = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(g), col, s);
  col.r += w * 0.0015;
  col.b -= w * 0.0015;
  float l = clamp((col.r + col.g + col.b) / 3.0, 0.0, 1.0);
  col += d * 0.255 * (1.0 - l) * (1.0 - l) - h * 0.255 * l * l;
  gl_FragColor = vec4(col, 1.0);
}`));
gl.linkProgram(program);
gl.useProgram(program);

gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER,
  new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const p = gl.getAttribLocation(program, "p");
gl.enableVertexAttribArray(p);
gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);

gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
[gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(x =>
  gl.texParameteri(gl.TEXTURE_2D, x, gl.CLAMP_TO_EDGE));
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

const uniforms = ["b","c","s","w","h","d"]
  .map(n => gl.getUniformLocation(program, n));

function render() {
  if (video.readyState >= 2) {
    names.forEach((n, i) => {
      let v = before && !busy ? defaults[i] : Number(slider(n).value);
      if (i !== 3) v /= 100;
      gl.uniform1f(uniforms[i], v);
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  requestAnimationFrame(render);
}
render();

function setValues(values) {
  before = false;
  names.forEach((n, i) => {
    if (values) slider(n).value = values[i];
    const v = Number(slider(n).value);
    $("video" + n + "Value").textContent =
      i < 3 ? v + "%" : (v > 0 ? "+" : "") + v;
  });
  $("videoBefore").textContent = "Show Original";
}

names.forEach(n => slider(n).addEventListener("input", () => setValues()));
$("videoAuto").onclick = () => setValues(auto);
$("videoReset").onclick = () => setValues(defaults);
$("videoBefore").onclick = () => {
  before = !before;
  $("videoBefore").textContent = before ? "Show Enhanced" : "Show Original";
};

videoFile.addEventListener("change", () => {
  const file = videoFile.files[0];
  if (!file) return;
  if (videoURL) URL.revokeObjectURL(videoURL);
  download.hidden = true;
  videoURL = URL.createObjectURL(file);
  video.onloadedmetadata = () => {
    $("videoEditor").hidden = false;
    const k = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * k / 2) * 2;
    canvas.height = Math.round(video.videoHeight * k / 2) * 2;
    gl.viewport(0, 0, canvas.width, canvas.height);
    setValues(defaults);
    status.textContent = "Video ready.";
  };
  video.onerror = () => status.textContent = "Ye video format open nahi hua.";
  video.src = videoURL;
});

function lock(on) {
  busy = on;
  exportButton.disabled = on;
  videoFile.disabled = on;
  video.controls = !on;
  exportButton.textContent = on ? "Processing Video..." : "Process & Export Video";
}

exportButton.onclick = async () => {
  if (busy || !video.videoWidth) return;
  if (!window.MediaRecorder || !canvas.captureStream) {
    status.textContent = "Is browser mein export support nahi hai.";
    return;
  }
  lock(true);
  download.hidden = true;

  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioOut = audioCtx.createMediaStreamDestination();
      const source = audioCtx.createMediaElementSource(video);
      source.connect(audioCtx.destination);
      source.connect(audioOut);
    }
    audioCtx.resume();
    video.pause();
    video.loop = false;
    if (video.currentTime > 0) {
      await new Promise(ok => {
        video.addEventListener("seeked", ok, { once: true });
        video.currentTime = 0;
      });
    }

    const stream = canvas.captureStream(30);
    audioOut.stream.getAudioTracks().forEach(t => stream.addTrack(t.clone()));

    const type = [
      "video/mp4;codecs=avc1,mp4a",
      "video/mp4",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ].find(t => MediaRecorder.isTypeSupported(t));

    const chunks = [];
    recorder = new MediaRecorder(stream,
      { mimeType: type, videoBitsPerSecond: 6000000 });
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      lock(false);
      if (!chunks.length) {
        status.textContent = "Export fail hua, dobara try karo.";
        return;
      }
      const blob = new Blob(chunks, { type: recorder.mimeType || type });
      if (downloadURL) URL.revokeObjectURL(downloadURL);
      downloadURL = URL.createObjectURL(blob);
      download.href = downloadURL;
      download.download = "kk-studio-enhanced." +
        (blob.type.includes("mp4") ? "mp4" : "webm");
      download.hidden = false;
      status.textContent = "Video ready (" +
        (blob.size / 1048576).toFixed(1) + " MB).";
    };

    await video.play();
    recorder.start(1000);
    status.textContent = "Processing... screen on aur tab khula rakho.";
  } catch (err) {
    console.error(err);
    lock(false);
    status.textContent = "Processing start nahi hui: " + err.message;
  }
};

video.addEventListener("ended", () => {
  if (busy && recorder && recorder.state !== "inactive") recorder.stop();
});

document.addEventListener("visibilitychange", () => {
  if (!busy || !recorder || recorder.state === "inactive") return;
  if (document.hidden) {
    recorder.pause();
    video.pause();

     /* ===== VIDEO ENHANCER ===== */
const videoFile = $("videoFile");

if (videoFile) {

const video = $("videoPreview");
const canvas = $("videoCanvas");
const status = $("videoStatus");
const exportButton = $("videoExport");
const download = $("videoDownload");
const names = ["Brightness","Contrast","Saturation","Warmth","Highlights","Shadows"];
const defaults = [100,100,100,0,0,0];
const auto = [108,112,112,5,12,20];
const slider = n => $("video" + n);
let file, videoURL, downloadURL;
let before = false, busy = false;

video.after(canvas);
canvas.className = "video-preview";
canvas.hidden = false;
canvas.style.marginTop = "8px";

const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
if (!gl) {
  status.textContent = "Your browser does not support this video tool.";
  return;
}

function shader(type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

const program = gl.createProgram();
gl.attachShader(program, shader(gl.VERTEX_SHADER, `
attribute vec2 p;
varying vec2 uv;
void main(){
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`));
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
precision mediump float;
varying vec2 uv;
uniform sampler2D tex;
uniform float b, c, s, w, h, d;
void main(){
  vec3 col = texture2D(tex, uv).rgb * b;
  col = (col - 0.5) * c + 0.5;
  float g = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(g), col, s);
  col.r += w * 0.0015;
  col.b -= w * 0.0015;
  float l = clamp((col.r + col.g + col.b) / 3.0, 0.0, 1.0);
  col += d * 0.255 * (1.0 - l) * (1.0 - l) - h * 0.255 * l * l;
  gl_FragColor = vec4(col, 1.0);
}`));
gl.linkProgram(program);
gl.useProgram(program);

gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER,
  new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
const p = gl.getAttribLocation(program, "p");
gl.enableVertexAttribArray(p);
gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
[gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(x =>
  gl.texParameteri(gl.TEXTURE_2D, x, gl.CLAMP_TO_EDGE));
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
const uniforms = ["b","c","s","w","h","d"]
  .map(n => gl.getUniformLocation(program, n));
   function resize(w, h) {
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  gl.viewport(0, 0, w, h);
}

function paint(source) {
  names.forEach((n, i) => {
    let v = before && !busy ? defaults[i] : Number(slider(n).value);
    if (i !== 3) v /= 100;
    gl.uniform1f(uniforms[i], v);
  });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

(function loop() {
  if (!busy && video.readyState >= 2) {
    resize(video.videoWidth, video.videoHeight);
    paint(video);
  }
  requestAnimationFrame(loop);
})();

function setValues(values) {
  before = false;
  names.forEach((n, i) => {
    if (values) slider(n).value = values[i];
    const v = Number(slider(n).value);
    $("video" + n + "Value").textContent =
      i < 3 ? v + "%" : (v > 0 ? "+" : "") + v;
  });
  $("videoBefore").textContent = "Show Original";
}

names.forEach(n => slider(n).addEventListener("input", () => setValues()));
$("videoAuto").onclick = () => setValues(auto);
$("videoReset").onclick = () => setValues(defaults);
$("videoBefore").onclick = () => {
  before = !before;
  $("videoBefore").textContent = before ? "Show Enhanced" : "Show Original";
};

videoFile.addEventListener("change", () => {
  if (!videoFile.files[0]) return;
  file = videoFile.files[0];
  if (videoURL) URL.revokeObjectURL(videoURL);
  download.hidden = true;
  videoURL = URL.createObjectURL(file);
  video.onloadedmetadata = () => {
    $("videoEditor").hidden = false;
    setValues(defaults);
    status.textContent = "Your video is ready. Adjust the settings.";
  };
  video.onerror = () => status.textContent = "This video format is not supported.";
  video.src = videoURL;
});

exportButton.onclick = async () => {
  if (busy || !file) return;
  busy = true;
  exportButton.disabled = videoFile.disabled = true;
  download.hidden = true;
  video.pause();
  status.textContent = "Starting...";

  try {
    const MB = await import("https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/+esm");
    const input = new MB.Input({
      source: new MB.BlobSource(file), formats: MB.ALL_FORMATS
    });
    const duration = await input.computeDuration();
    const output = new MB.Output({
      format: new MB.Mp4OutputFormat(), target: new MB.BufferTarget()
    });
    const frame = document.createElement("canvas");
    const fctx = frame.getContext("2d");

    const conversion = await MB.Conversion.init({
      input,
      output,
      video: {
        codec: "avc",
        bitrate: Math.round(Math.max(8000000, file.size * 8 / duration * 1.2)),
        forceTranscode: true,
        allowTransformationMetadata: false,
        process: sample => {
          const w = sample.displayWidth, h = sample.displayHeight;
          if (frame.width !== w || frame.height !== h) {
            frame.width = w;
            frame.height = h;
          }
          sample.draw(fctx, 0, 0, w, h);
          resize(w, h);
          paint(frame);
          return canvas;
        }
      }
    });

    const lost = conversion.discardedTracks.some(d => d.track.type === "audio");
    if (!conversion.isValid || lost) {
      throw new Error("This browser cannot export this video.");
    }
    conversion.onProgress = x =>
      status.textContent = "Processing: " + Math.round(x * 100) +
        "%. Please keep this page open.";
    await conversion.execute();

    const blob = new Blob([output.target.buffer], { type: "video/mp4" });
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = URL.createObjectURL(blob);
    download.href = downloadURL;
    download.download = "kk-studio-enhanced.mp4";
    download.hidden = false;
    status.textContent = "Done! Your video is ready to download (" +
      (blob.size / 1048576).toFixed(1) + " MB).";
  } catch (err) {
    console.error(err);
    status.textContent = "Export failed: " + err.message;
  }
  busy = false;
  exportButton.disabled = videoFile.disabled = false;
};

}

})();
