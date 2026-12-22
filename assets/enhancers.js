(() => {
"use strict";

const $ = id => document.getElementById(id);

/* ===== PHOTO ENHANCER ===== */
const photoFile = $("photoFile");

if (photoFile) {

const canvas = $("photoPreview");
const ctx = canvas.getContext("2d", { willReadFrequently:true });
const editor = $("photoEditor");
const status = $("photoStatus");
const download = $("photoDownload");
const placeholder = $("photoPlaceholder");

const photoIds = ["Brightness","Contrast","Saturation","Warmth",
  "Sharpness","Vibrance","Highlights","Shadows"].map(n => "photo" + n);

const make = values => Object.fromEntries(photoIds.map((id,i) => [id, values[i]]));
const photoDefaults = make([100,100,100,0,0,0,0,0]);
const presets = {
  custom: photoDefaults,
  auto: make([106,110,108,3,22,15,12,18]),
  natural: make([103,105,104,2,15,8,5,10]),
  vivid: make([105,115,128,0,25,35,8,12]),
  portrait: make([106,104,105,5,12,12,8,15]),
  bright: make([115,105,108,0,15,12,-12,25]),
  warm: make([104,106,108,22,12,10,5,10])
};

let photoImage = null;
let photoURL = null;
let photoDownloadURL = null;
let photoBeforeMode = false;
let photoFrame = null;
let originalWidth = 0;
let originalHeight = 0;

const MAX_PREVIEW_SIDE = 1500;
const MAX_EXPORT_SIDE = 3000;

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

function clamp(value){
  return Math.max(0,Math.min(255,value));
}

function photoRender(){
  if (!photoImage) return;
  photoUpdateLabels();
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(photoImage,0,0,canvas.width,canvas.height);
  if (photoBeforeMode) return;

  const v = id => Number($(id).value);
  const imageData = ctx.getImageData(0,0,canvas.width,canvas.height);
  const data = imageData.data;

  const brightness = v("photoBrightness") / 100;
  const contrast = v("photoContrast") / 100;
  const saturation = v("photoSaturation") / 100;
  const warmth = v("photoWarmth");
  const sharpness = v("photoSharpness") / 100;
  const vibrance = v("photoVibrance") / 100;
  const highlights = v("photoHighlights") / 100;
  const shadows = v("photoShadows") / 100;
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
    blurred = tctx.getImageData(0,0,canvas.width,canvas.height).data;
  }

  for (let i=0;i<data.length;i+=4){
    let r = data[i];
    let g = data[i+1];
    let b = data[i+2];

    if (blurred){
      r += (r - blurred[i]) * sharpness * 1.8;
      g += (g - blurred[i+1]) * sharpness * 1.8;
      b += (b - blurred[i+2]) * sharpness * 1.8;
    }

    r = r * brightness * contrastFactor / 255 + contrastOffset;
    g = g * brightness * contrastFactor / 255 + contrastOffset;
    b = b * brightness * contrastFactor / 255 + contrastOffset;

    const gray = 0.299*r + 0.587*g + 0.114*b;
    const max = Math.max(r,g,b);
    const min = Math.min(r,g,b);
    const current = max === 0 ? 0 : (max-min)/max;
    const sat = saturation * (1 + vibrance*(1-current));

    r = gray+(r-gray)*sat + warmth*0.65;
    g = gray+(g-gray)*sat;
    b = gray+(b-gray)*sat - warmth*0.65;

    const luminance = (r+g+b)/3;
    const dark = 1-luminance/255;
    const light = luminance/255;
    const change = shadows*85*dark*dark - highlights*85*light*light;

    data[i] = clamp(r+change);
    data[i+1] = clamp(g+change);
    data[i+2] = clamp(b+change);
  }

  ctx.putImageData(imageData,0,0);
}

function photoScheduleRender(){
  if (photoFrame !== null) cancelAnimationFrame(photoFrame);
  photoFrame = requestAnimationFrame(() => {
    photoFrame = null;
    photoRender();
  });
}

function photoSet(values){
  photoIds.forEach(id => { $(id).value = values[id]; });
  photoBeforeMode = false;
  $("photoBefore").textContent = "Show Original";
  photoScheduleRender();
}

photoFile.addEventListener("change",()=>{
  const file = photoFile.files[0];
  if (!file) return;
  if (!file.type.startsWith("image/")){
    status.textContent = "Please choose a valid image.";
    return;
  }
  if (file.size > 30*1024*1024){
    status.textContent = "Please choose an image smaller than 30 MB.";
    photoFile.value = "";
    return;
  }
  if (photoURL) URL.revokeObjectURL(photoURL);
  if (photoDownloadURL) URL.revokeObjectURL(photoDownloadURL);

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
    if (placeholder) placeholder.hidden = true;
    $("photoPreset").value = "custom";
    photoSet(photoDefaults);
    status.textContent = "Photo ready. Adjust the settings or choose a preset.";
  };
  photoImage.onerror = ()=>{
    status.textContent = "Could not load this image. Try another photo.";
  };
  photoImage.src = photoURL;
});

photoIds.forEach(id=>{
  $(id).addEventListener("input",()=>{
    $("photoPreset").value = "custom";
    photoBeforeMode = false;
    $("photoBefore").textContent = "Show Original";
    photoUpdateLabels();
    photoScheduleRender();
  },{passive:true});
});

$("photoAuto").addEventListener("click",()=>{
  photoSet(presets.auto);
  $("photoPreset").value = "auto";
  status.textContent = "Auto Improve applied.";
});

$("photoPreset").addEventListener("change",()=>{
  const selected = $("photoPreset").value;
  photoSet(presets[selected] || photoDefaults);
  status.textContent = selected === "custom"
    ? "Custom editing selected."
    : "Preset applied successfully.";
});

$("photoBefore").addEventListener("click",()=>{
  photoBeforeMode = !photoBeforeMode;
  $("photoBefore").textContent = photoBeforeMode ? "Show Enhanced" : "Show Original";
  photoScheduleRender();
});

$("photoReset").addEventListener("click",()=>{
  $("photoPreset").value = "custom";
  photoSet(photoDefaults);
  status.textContent = "Settings reset.";
});

$("photoSave").addEventListener("click",()=>{
  if (!photoImage){
    status.textContent = "Please choose a photo first.";
    return;
  }
  if (photoFrame !== null){
    cancelAnimationFrame(photoFrame);
    photoFrame = null;
  }
  photoBeforeMode = false;
  const oldWidth = canvas.width;
  const oldHeight = canvas.height;
  const scale = Math.min(1, MAX_EXPORT_SIDE / Math.max(originalWidth,originalHeight));
  canvas.width = Math.max(1,Math.round(originalWidth*scale));
  canvas.height = Math.max(1,Math.round(originalHeight*scale));
  photoRender();

  const format = $("photoFormat").value;
  const extension = format === "image/png" ? "png" :
    format === "image/webp" ? "webp" : "jpg";
  status.textContent = "Preparing enhanced photo...";

  canvas.toBlob(blob=>{
    canvas.width = oldWidth;
    canvas.height = oldHeight;
    photoScheduleRender();
    if (!blob){
      status.textContent = "Export failed. Please try another format.";
      return;
    }
    if (photoDownloadURL) URL.revokeObjectURL(photoDownloadURL);
    photoDownloadURL = URL.createObjectURL(blob);
    download.href = photoDownloadURL;
    download.download = "kk-studio-enhanced." + extension;
    download.hidden = false;
    status.textContent = "Enhanced photo is ready to download.";
  },format,0.94);
});

}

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

let file = null, videoURL = null, downloadURL = null;
let before = false, busy = false, painter = null;

/* Effects (GPU). If this fails, upload still works. */
function createPainter(){
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer:true });
  if (!gl) return null;

  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };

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
uniform float b, c, s, w, h, d, k;
uniform vec2 px;
void main(){
  vec3 src = texture2D(tex, uv).rgb;
  vec3 near = (texture2D(tex, uv + vec2(px.x, 0.0)).rgb +
               texture2D(tex, uv - vec2(px.x, 0.0)).rgb +
               texture2D(tex, uv + vec2(0.0, px.y)).rgb +
               texture2D(tex, uv - vec2(0.0, px.y)).rgb) * 0.25;
  vec3 col = clamp(src + (src - near) * k, 0.0, 1.0) * b;
  col = (col - 0.5) * c + 0.5;
  float g = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(g), col, s);
  col.r += w * 0.0025;
  col.b -= w * 0.0025;
  float l = clamp((col.r + col.g + col.b) / 3.0, 0.0, 1.0);
  col += d * 0.255 * (1.0 - l) * (1.0 - l) - h * 0.255 * l * l;
  gl_FragColor = vec4(col, 1.0);
}`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const uniforms = ["b","c","s","w","h","d"]
    .map(n => gl.getUniformLocation(program, n));

  const sharp = gl.getUniformLocation(program, "k");
  const pixel = gl.getUniformLocation(program, "px");

  return (source, w, h) => {
    gl.uniform1f(sharp, before && !busy ? 0 : 0.45);
    gl.uniform2f(pixel, 1 / w, 1 / h);
    if (canvas.width !== w || canvas.height !== h){
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    names.forEach((n, i) => {
      let v = before && !busy ? defaults[i] : Number(slider(n).value);
      if (i !== 3) v /= 100;
      gl.uniform1f(uniforms[i], v);
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

try { painter = createPainter(); }
catch (err) { console.error(err); }

if (painter){
  video.after(canvas);
  canvas.className = "video-preview";
  canvas.style.marginTop = "8px";
}

function loop(){
  if (!busy && painter && video.readyState >= 2 && video.videoWidth){
    try {
      const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      painter(video, Math.round(video.videoWidth * k), Math.round(video.videoHeight * k));
      canvas.hidden = false;
    } catch (err) {
      console.error(err);
    }
  }
  requestAnimationFrame(loop);
}
loop();

function setValues(values){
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
  videoURL = URL.createObjectURL(file);
  download.hidden = true;
  canvas.hidden = true;
  $("videoEditor").hidden = false;
  setValues(defaults);
  status.textContent = "Loading your video...";
  video.onloadeddata = () => {
    status.textContent = "Your video is ready. Adjust the settings.";
  };
  video.onerror = () => {
    status.textContent = "Your browser cannot play this video. Try an MP4 (H.264) video.";
  };
  video.preload = "auto";
  video.src = videoURL;
  video.load();
});

exportButton.onclick = async () => {
  if (busy) return;
  if (!file){
    status.textContent = "Please select a video first.";
    return;
  }
  if (!painter || !window.VideoEncoder){
    status.textContent = "Export is not supported here. Please use the latest Chrome.";
    return;
  }
  busy = true;
  exportButton.disabled = videoFile.disabled = true;
  download.hidden = true;
  video.pause();
  status.textContent = "Starting...";

  const srcW = video.videoWidth, srcH = video.videoHeight;
  video.removeAttribute("src");
  video.onerror = video.onloadeddata = null;
  video.load();

  // If the page crashed last time, use a lighter size
  let crashed = false;
  try {
    crashed = localStorage.getItem("kkExport") === "1";
    localStorage.setItem("kkExport", "1");
  } catch (e) {}

  try {
    let MB;
    try {
      MB = await import("https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/+esm");
    } catch (e) {
      throw new Error("Could not load the export library. Check your internet. " + e.message);
    }

    // Try best quality first, then safer options
    const all = [
      { side: 1920, codec: "avc", Format: MB.Mp4OutputFormat,  type: "mp4" },
      { side: 1280, codec: "avc", Format: MB.Mp4OutputFormat,  type: "mp4" },
      { side: 960,  codec: "vp8", Format: MB.WebMOutputFormat, type: "webm" }
    ];
    const tries = crashed ? all.slice(1) : all;

    let blob = null, ext = "", problem = "Unknown error";

    let fps = 0;
    try {
      const probe = new MB.Input({
        source: new MB.BlobSource(file), formats: MB.ALL_FORMATS
      });
      const track = await probe.getPrimaryVideoTrack();
      fps = (await track.computePacketStats(60)).averagePacketRate;
    } catch (e) { console.warn(e); }

    // First try the phone's fast hardware encoder, then normal mode
    const plan = [{ ...tries[0], hw: true }, ...tries];

    for (const t of plan){
      try {
        const input = new MB.Input({
          source: new MB.BlobSource(file), formats: MB.ALL_FORMATS
        });
        const output = new MB.Output({
          format: new t.Format(), target: new MB.BufferTarget()
        });
        const frame = document.createElement("canvas");
        const fctx = frame.getContext("2d");

        const big = Math.max(srcW, srcH);
        const k = big > t.side ? t.side / big : 1;
        const even = n => Math.round(n * k / 2) * 2;
        const pixels = even(srcW) * even(srcH);

        const options = {
          codec: t.codec,
          bitrate: Math.round(Math.min(24000000, Math.max(5000000, pixels * 8))),
          forceTranscode: true,
          hardwareAcceleration: t.hw ? "prefer-hardware" : "no-preference",
          allowTransformationMetadata: false,
          process: sample => {
            const w = sample.displayWidth, h = sample.displayHeight;
            if (!sample.rotation){
              painter(sample.toCanvasImageSource(), w, h); // no extra copy
              return canvas;
            }
            if (frame.width !== w || frame.height !== h){
              frame.width = w;
              frame.height = h;
            }
            sample.draw(fctx, 0, 0, w, h);
            painter(frame, w, h);
            return canvas;
          }
        };
        if (fps > 31) options.frameRate = 30;
        if (k < 1) options.width = even(srcW);

        const conversion = await MB.Conversion.init({ input, output, video: options });
        const dropped = conversion.discardedTracks
          .filter(d => d.track.type === "video" || d.track.type === "audio");
        if (!conversion.isValid || dropped.length){
          throw new Error(dropped.map(d => d.track.type + ": " + d.reason).join(", ")
            || "conversion not possible");
        }
        conversion.onProgress = x => {
          status.textContent = "Processing: " + Math.round(x * 100) +
            "%. Please keep this page open.";
        };
        await conversion.execute();

        blob = new Blob([output.target.buffer], { type: "video/" + t.type });
        ext = t.type;
        break;
      } catch (e) {
        console.error(e);
        problem = e.message;
      }
    }

    if (!blob) throw new Error(problem);

    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = URL.createObjectURL(blob);
    download.href = downloadURL;
    download.download = "kk-studio-enhanced." + ext;
    download.hidden = false;
    status.textContent = "Done! Your video is ready to download (" +
      (blob.size / 1048576).toFixed(1) + " MB).";
  } catch (err) {
    console.error(err);
    status.textContent = "Export failed: " + err.message;
  }
  try { localStorage.removeItem("kkExport"); } catch (e) {}
  video.onloadeddata = null;
  video.src = videoURL;
  busy = false;
  exportButton.disabled = videoFile.disabled = false;
};

}

})();
