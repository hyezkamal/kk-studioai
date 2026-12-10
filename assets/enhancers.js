(() => {
"use strict";

/* =====================================
   KK STUDIO - PHOTO & VIDEO ENHANCER
   Browser-based processing
===================================== */

const $ = id => document.getElementById(id);

const clamp = (n, min, max) =>
  Math.max(min, Math.min(max, n));

/* =====================================
   PHOTO ENHANCER
===================================== */

(() => {
  const file = $("photoFile");
  const preview = $("photoPreview");
  const editor = $("photoEditor");
  const status = $("photoStatus");

  if (!file || !preview || !editor || !status) return;

  const brightness = $("photoBrightness");
  const contrast = $("photoContrast");
  const saturation = $("photoSaturation");
  const warmth = $("photoWarmth");

  const brightnessValue = $("photoBrightnessValue");
  const contrastValue = $("photoContrastValue");
  const saturationValue = $("photoSaturationValue");
  const warmthValue = $("photoWarmthValue");

  const auto = $("photoAuto");
  const before = $("photoBefore");
  const reset = $("photoReset");
  const save = $("photoSave");
  const download = $("photoDownload");

  let originalURL = null;
  let outputURL = null;
  let originalImage = null;
  let showingBefore = false;

  const defaults = {
    brightness: 100,
    contrast: 100,
    saturation: 100,
    warmth: 0
  };

  function setStatus(message) {
    status.textContent = message;
  }

  function revokeOutput() {
    if (outputURL) {
      URL.revokeObjectURL(outputURL);
      outputURL = null;
    }

    download.hidden = true;
    download.removeAttribute("href");
  }

  function getValues() {
    return {
      brightness: Number(brightness.value),
      contrast: Number(contrast.value),
      saturation: Number(saturation.value),
      warmth: Number(warmth.value)
    };
  }

  function updateLabels() {
    brightnessValue.textContent = brightness.value + "%";
    contrastValue.textContent = contrast.value + "%";
    saturationValue.textContent = saturation.value + "%";
    warmthValue.textContent = warmth.value + "%";
  }

  function getFilter(values) {
    const warmthAmount = values.warmth / 100;

    return [
      `brightness(${values.brightness}%)`,
      `contrast(${values.contrast}%)`,
      `saturate(${values.saturation}%)`,
      `sepia(${warmthAmount * 30}%)`
    ].join(" ");
  }

  function updatePreview() {
    if (!originalImage) return;

    revokeOutput();

    if (showingBefore) {
      preview.style.filter = "none";
      return;
    }

    preview.style.filter = getFilter(getValues());
  }

  function resetSettings() {
    brightness.value = defaults.brightness;
    contrast.value = defaults.contrast;
    saturation.value = defaults.saturation;
    warmth.value = defaults.warmth;

    showingBefore = false;
    before.textContent = "Before / After";

    updateLabels();
    updatePreview();
  }

  [brightness, contrast, saturation, warmth].forEach(input => {
    input.addEventListener("input", () => {
      showingBefore = false;
      before.textContent = "Before / After";

      updateLabels();
      updatePreview();
    });
  });

  file.addEventListener("change", () => {
    const selected = file.files && file.files[0];

    revokeOutput();

    if (originalURL) {
      URL.revokeObjectURL(originalURL);
      originalURL = null;
    }

    originalImage = null;
    preview.hidden = true;
    editor.hidden = true;

    if (!selected) {
      setStatus("Choose a photo to begin.");
      return;
    }

    if (!selected.type.startsWith("image/")) {
      setStatus("Please select a valid image.");
      file.value = "";
      return;
    }

    setStatus("Loading photo...");

    originalURL = URL.createObjectURL(selected);

    const img = new Image();

    img.onload = () => {
      originalImage = img;

      preview.src = originalURL;
      preview.hidden = false;
      editor.hidden = false;

      resetSettings();

      setStatus(
        `Photo loaded successfully. ${img.naturalWidth} × ${img.naturalHeight} pixels.`
      );
    };

    img.onerror = () => {
      setStatus("Could not load this photo.");
      URL.revokeObjectURL(originalURL);
      originalURL = null;
    };

    img.src = originalURL;
  });

  auto.addEventListener("click", () => {
    if (!originalImage) return;

    brightness.value = 108;
    contrast.value = 112;
    saturation.value = 112;
    warmth.value = 8;

    showingBefore = false;
    before.textContent = "Before / After";

    updateLabels();
    updatePreview();

    setStatus("Auto Improve applied. Adjust settings if needed.");
  });

  before.addEventListener("click", () => {
    if (!originalImage) return;

    showingBefore = !showingBefore;

    before.textContent = showingBefore
      ? "Show Enhanced"
      : "Before / After";

    updatePreview();
  });

  reset.addEventListener("click", () => {
    if (!originalImage) return;

    resetSettings();
    setStatus("Photo settings reset.");
  });

  save.addEventListener("click", () => {
    if (!originalImage) {
      setStatus("Choose a photo first.");
      return;
    }

    setStatus("Preparing enhanced photo...");
    save.disabled = true;

    try {
      const width = originalImage.naturalWidth;
      const height = originalImage.naturalHeight;

      if (!width || !height || width * height > 40000000) {
        throw new Error(
          "Image is too large for this device. Try a smaller photo."
        );
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("Canvas processing is not supported.");
      }

      const values = getValues();

      ctx.filter = getFilter(values);
      ctx.drawImage(originalImage, 0, 0, width, height);
      ctx.filter = "none";

      canvas.toBlob(blob => {
        save.disabled = false;

        if (!blob) {
          setStatus("Could not create enhanced photo.");
          return;
        }

        revokeOutput();

        outputURL = URL.createObjectURL(blob);

        download.href = outputURL;
        download.download = "KK-Studio-Enhanced.png";
        download.hidden = false;

        setStatus("Enhanced photo is ready to download.");
      }, "image/png");

    } catch (error) {
      save.disabled = false;
      console.error(error);
      setStatus(error.message || "Photo processing failed.");
    }
  });

  window.addEventListener("beforeunload", () => {
    if (originalURL) URL.revokeObjectURL(originalURL);
    if (outputURL) URL.revokeObjectURL(outputURL);
  });

})();


/* =====================================
   VIDEO ENHANCER
===================================== */

(() => {
  const file = $("videoFile");
  const video = $("videoPreview");
  const editor = $("videoEditor");
  const canvas = $("videoCanvas");
  const status = $("videoStatus");

  if (!file || !video || !editor || !canvas || !status) return;

  const brightness = $("videoBrightness");
  const contrast = $("videoContrast");
  const saturation = $("videoSaturation");

  const brightnessValue = $("videoBrightnessValue");
  const contrastValue = $("videoContrastValue");
  const saturationValue = $("videoSaturationValue");

  const before = $("videoBefore");
  const reset = $("videoReset");
  const exportButton = $("videoExport");
  const download = $("videoDownload");

  let originalURL = null;
  let outputURL = null;
  let showingBefore = false;
  let exporting = false;
  let animationFrame = null;
  let recorder = null;
  let recordingChunks = [];
  let activeStream = null;

  function setStatus(message) {
    status.textContent = message;
  }

  function revokeOutput() {
    if (outputURL) {
      URL.revokeObjectURL(outputURL);
      outputURL = null;
    }

    download.hidden = true;
    download.removeAttribute("href");
  }

  function getValues() {
    return {
      brightness: Number(brightness.value),
      contrast: Number(contrast.value),
      saturation: Number(saturation.value)
    };
  }

  function getFilter(values) {
    return [
      `brightness(${values.brightness}%)`,
      `contrast(${values.contrast}%)`,
      `saturate(${values.saturation}%)`
    ].join(" ");
  }

  function updateLabels() {
    brightnessValue.textContent = brightness.value + "%";
    contrastValue.textContent = contrast.value + "%";
    saturationValue.textContent = saturation.value + "%";
  }

  function updatePreview() {
    if (showingBefore) {
      video.style.filter = "none";
      return;
    }

    video.style.filter = getFilter(getValues());
  }

  function resetSettings() {
    brightness.value = 100;
    contrast.value = 100;
    saturation.value = 100;

    showingBefore = false;
    before.textContent = "Before / After";

    updateLabels();
    updatePreview();
  }

  [brightness, contrast, saturation].forEach(input => {
    input.addEventListener("input", () => {
      showingBefore = false;
      before.textContent = "Before / After";

      updateLabels();
      updatePreview();

      revokeOutput();
    });
  });

  file.addEventListener("change", () => {
    const selected = file.files && file.files[0];

    revokeOutput();

    if (originalURL) {
      URL.revokeObjectURL(originalURL);
      originalURL = null;
    }

    video.pause();
    video.removeAttribute("src");
    video.load();

    editor.hidden = true;
    video.hidden = true;

    if (!selected) {
      setStatus("Choose a video to begin.");
      return;
    }

    if (!selected.type.startsWith("video/")) {
      setStatus("Please select a valid video.");
      file.value = "";
      return;
    }

    if (selected.size > 500 * 1024 * 1024) {
      setStatus("For mobile performance, choose a video smaller than 500 MB.");
      file.value = "";
      return;
    }

    setStatus("Loading video...");

    originalURL = URL.createObjectURL(selected);
    video.src = originalURL;

    video.onloadedmetadata = () => {
      video.hidden = false;
      editor.hidden = false;

      resetSettings();

      setStatus(
        `Video loaded. ${video.videoWidth} × ${video.videoHeight} pixels. Duration: ${video.duration.toFixed(1)} seconds.`
      );
    };

    video.onerror = () => {
      setStatus("Could not load this video.");
    };
  });

  before.addEventListener("click", () => {
    showingBefore = !showingBefore;

    before.textContent = showingBefore
      ? "Show Enhanced"
      : "Before / After";

    updatePreview();
  });

  reset.addEventListener("click", () => {
    resetSettings();
    setStatus("Video settings reset.");
  });

  function stopDrawing() {
    if (animationFrame !== null) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
    }
  }

  function drawFrame() {
    if (!exporting) return;

    if (video.readyState >= 2) {
      const ctx = canvas.getContext("2d");

      ctx.filter = getFilter(getValues());

      ctx.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
      );

      ctx.filter = "none";
    }

    animationFrame = requestAnimationFrame(drawFrame);
  }

  function getMimeType() {
    if (!window.MediaRecorder) return "";

    const types = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];

    return types.find(type =>
      MediaRecorder.isTypeSupported(type)
    ) || "";
  }

  function stopTracks(stream) {
    if (!stream) return;

    stream.getTracks().forEach(track => {
      try {
        track.stop();
      } catch (_) {}
    });
  }

  function finishExport() {
    stopDrawing();

    if (activeStream) {
      stopTracks(activeStream);
      activeStream = null;
    }

    exporting = false;
    exportButton.disabled = false;
  }

  exportButton.addEventListener("click", async () => {
    if (exporting) return;

    if (!video.src || !Number.isFinite(video.duration)) {
      setStatus("Choose a valid video first.");
      return;
    }

    if (!window.MediaRecorder || !canvas.captureStream) {
      setStatus(
        "Video export is not supported in this browser. Try an updated Chrome browser."
      );
      return;
    }

    const mimeType = getMimeType();

    if (!mimeType) {
      setStatus("This browser does not support WebM video export.");
      return;
    }

    if (video.videoWidth * video.videoHeight > 8294400) {
      setStatus("This video resolution is too large for reliable mobile export.");
      return;
    }

    exportButton.disabled = true;
    revokeOutput();

    try {
      video.pause();
      video.currentTime = 0;

      await new Promise((resolve, reject) => {
        if (video.readyState >= 2) {
          resolve();
          return;
        }

        video.addEventListener("loadeddata", resolve, { once: true });
        video.addEventListener("error", reject, { once: true });
      });

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        throw new Error("Canvas is not supported.");
      }

      ctx.filter = getFilter(getValues());
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";

      const canvasStream = canvas.captureStream(30);

      const videoTracks = canvasStream.getVideoTracks();

      if (!videoTracks.length) {
        throw new Error("Could not create video stream.");
      }

      let audioTracks = [];

      const capture = video.captureStream || video.mozCaptureStream;

      if (capture) {
        try {
          const sourceStream = capture.call(video);
          audioTracks = sourceStream.getAudioTracks();
        } catch (error) {
          console.warn("Audio capture unavailable:", error);
        }
      }

      activeStream = new MediaStream([
        ...videoTracks,
        ...audioTracks
      ]);

      recordingChunks = [];

      recorder = new MediaRecorder(activeStream, {
        mimeType
      });

      recorder.ondataavailable = event => {
        if (event.data && event.data.size > 0) {
          recordingChunks.push(event.data);
        }
      };

      recorder.onerror = event => {
        console.error("Recorder error:", event);
        setStatus("Video recording failed.");
        finishExport();
      };

      recorder.onstop = () => {
        finishExport();

        const blob = new Blob(recordingChunks, {
          type: mimeType
        });

        if (!blob.size) {
          setStatus("No video data was created.");
          return;
        }

        outputURL = URL.createObjectURL(blob);

        download.href = outputURL;
        download.download = "KK-Studio-Enhanced.webm";
        download.hidden = false;

        const audioNote = audioTracks.length
          ? " Original audio included."
          : " This browser could not capture the original audio.";

        setStatus(
          "Enhanced video is ready. WebM format." + audioNote
        );
      };

      exporting = true;

      recorder.start(1000);

      setStatus("Processing video... Keep this page open.");

      video.currentTime = 0;

      await video.play();

      drawFrame();

      video.onended = () => {
        if (recorder && recorder.state !== "inactive") {
          recorder.stop();
        }
      };

      video.onerror = () => {
        if (recorder && recorder.state !== "inactive") {
          recorder.stop();
        }
        setStatus("Video playback failed during export.");
      };

    } catch (error) {
      console.error(error);

      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch (_) {}
      }

      finishExport();

      setStatus(
        error.message || "Could not export this video."
      );
    }
  });

  window.addEventListener("beforeunload", () => {
    stopDrawing();
    stopTracks(activeStream);

    if (originalURL) URL.revokeObjectURL(originalURL);
    if (outputURL) URL.revokeObjectURL(outputURL);
  });

  updateLabels();

})();

})();
        
