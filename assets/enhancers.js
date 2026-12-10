(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  // ---------------- PHOTO ENHANCER ----------------

  const photoFile = $("photoFile");

  if (photoFile) {
    const canvas = $("photoPreview");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const editor = $("photoEditor");
    const status = $("photoStatus");
    const download = $("photoDownload");

    const photoIds = [
      "photoBrightness", "photoContrast", "photoSaturation",
      "photoWarmth", "photoSharpness", "photoVibrance",
      "photoHighlights", "photoShadows"
    ];

    const photoDefaults = {
      photoBrightness: 100, photoContrast: 100,
      photoSaturation: 100, photoWarmth: 0,
      photoSharpness: 0, photoVibrance: 0,
      photoHighlights: 0, photoShadows: 0
    };

    let photoImage = null;
    let photoBeforeMode = false;
    let photoURL = null;
    let photoDownloadURL = null;

    const photoValues = () => {
      const values = {};
      photoIds.forEach(id => values[id] = Number($(id).value));
      return values;
    };

    function photoUpdateLabels() {
      photoIds.forEach(id => {
        const output = $(id + "Value");
        if (!output) return;
        const value = Number($(id).value);
        output.textContent =
          ["photoBrightness", "photoContrast", "photoSaturation"].includes(id)
            ? value + "%"
            : (value > 0 ? "+" : "") + value;
      });
    }

    function photoDrawOriginal() {
      if (!photoImage) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(photoImage, 0, 0, canvas.width, canvas.height);
    }

    function photoRender() {
      if (!photoImage) return;
      photoUpdateLabels();
      photoDrawOriginal();

      if (photoBeforeMode) return;

      const values = photoValues();
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      let blurred = null;

      if (values.photoSharpness > 0) {
        const temp = document.createElement("canvas");
        temp.width = canvas.width;
        temp.height = canvas.height;
        const tctx = temp.getContext("2d", { willReadFrequently: true });
        tctx.filter = "blur(1px)";
        tctx.drawImage(canvas, 0, 0);
        tctx.filter = "none";
        blurred = tctx.getImageData(0, 0, canvas.width, canvas.height).data;
      }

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

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i], g = data[i + 1], b = data[i + 2];

        if (blurred && sharpness > 0) {
          r += (r - blurred[i]) * sharpness * 1.8;
          g += (g - blurred[i + 1]) * sharpness * 1.8;
          b += (b - blurred[i + 2]) * sharpness * 1.8;
        }

        r *= brightness;
        g *= brightness;
        b *= brightness;

        r = r * contrastFactor / 255 + contrastOffset;
        g = g * contrastFactor / 255 + contrastOffset;
        b = b * contrastFactor / 255 + contrastOffset;

        const gray = 0.299 * r + 0.587 * g + 0.114 * b;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const currentSaturation = max === 0 ? 0 : (max - min) / max;
        const vibranceBoost = 1 + vibrance * (1 - currentSaturation);
        const sat = saturation * vibranceBoost;

        r = gray + (r - gray) * sat;
        g = gray + (g - gray) * sat;
        b = gray + (b - gray) * sat;

        r += warmth * 0.65;
        b -= warmth * 0.65;

        const luminance = (r + g + b) / 3;
        const shadowAmount = 1 - luminance / 255;
        const highlightAmount = luminance / 255;
        const shadowChange = shadows * 85 * shadowAmount * shadowAmount;
        const highlightChange = -highlights * 85 * highlightAmount * highlightAmount;

        r += shadowChange + highlightChange;
        g += shadowChange + highlightChange;
        b += shadowChange + highlightChange;

        data[i] = Math.max(0, Math.min(255, r));
        data[i + 1] = Math.max(0, Math.min(255, g));
        data[i + 2] = Math.max(0, Math.min(255, b));
      }

      ctx.putImageData(imageData, 0, 0);
    }

    function photoSet(values) {
      photoIds.forEach(id => {
        if (values[id] !== undefined) $(id).value = values[id];
      });
      photoBeforeMode = false;
      $("photoBefore").textContent = "Show Original";
      photoRender();
    }

    photoFile.addEventListener("change", () => {
      const file = photoFile.files[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        status.textContent = "Please choose a valid image.";
        return;
      }

      if (photoURL) URL.revokeObjectURL(photoURL);
      if (photoDownloadURL) URL.revokeObjectURL(photoDownloadURL);

      download.hidden = true;
      photoURL = URL.createObjectURL(file);
      photoImage = new Image();

      photoImage.onload = () => {
        const maxSide = 3000;
        const scale = Math.min(1, maxSide / Math.max(photoImage.naturalWidth, photoImage.naturalHeight));

        canvas.width = Math.round(photoImage.naturalWidth * scale);
        canvas.height = Math.round(photoImage.naturalHeight * scale);

        editor.hidden = false;
        canvas.hidden = false;
        photoSet(photoDefaults);
        status.textContent = "Photo ready. Adjust the settings or choose a preset.";
      };

      photoImage.onerror = () => {
        status.textContent = "Could not load this image. Try another photo.";
      };

      photoImage.src = photoURL;
    });

    photoIds.forEach(id => {
      $(id).addEventListener("input", () => {
        $("photoPreset").value = "custom";
        photoBeforeMode = false;
        $("photoBefore").textContent = "Show Original";
        photoRender();
      });
    });

    $("photoAuto").addEventListener("click", () => {
      photoSet({
        photoBrightness: 106, photoContrast: 110,
        photoSaturation: 108, photoWarmth: 3,
        photoSharpness: 22, photoVibrance: 15,
        photoHighlights: 12, photoShadows: 18
      });
      $("photoPreset").value = "auto";
      status.textContent = "Auto Improve applied. Adjust settings if needed.";
    });

    $("photoPreset").addEventListener("change", () => {
      const presets = {
        custom: photoDefaults,
        auto: {
          photoBrightness: 106, photoContrast: 110, photoSaturation: 108,
          photoWarmth: 3, photoSharpness: 22, photoVibrance: 15,
          photoHighlights: 12, photoShadows: 18
        },
        natural: {
          photoBrightness: 103, photoContrast: 105, photoSaturation: 104,
          photoWarmth: 2, photoSharpness: 15, photoVibrance: 8,
          photoHighlights: 5, photoShadows: 10
        },
        vivid: {
          photoBrightness: 105, photoContrast: 115, photoSaturation: 128,
          photoWarmth: 0, photoSharpness: 25, photoVibrance: 35,
          photoHighlights: 8, photoShadows: 12
        },
        portrait: {
          photoBrightness: 106, photoContrast: 104, photoSaturation: 105,
          photoWarmth: 5, photoSharpness: 12, photoVibrance: 12,
          photoHighlights: 8, photoShadows: 15
        },
        bright: {
          photoBrightness: 115, photoContrast: 105, photoSaturation: 108,
          photoWarmth: 0, photoSharpness: 15, photoVibrance: 12,
          photoHighlights: -12, photoShadows: 25
        },
        warm: {
          photoBrightness: 104, photoContrast: 106, photoSaturation: 108,
          photoWarmth: 22, photoSharpness: 12, photoVibrance: 10,
          photoHighlights: 5, photoShadows: 10
        }
      };

      photoSet(presets[$("photoPreset").value] || photoDefaults);
    });

    $("photoBefore").addEventListener("click", () => {
      photoBeforeMode = !photoBeforeMode;
      $("photoBefore").textContent = photoBeforeMode ? "Show Enhanced" : "Show Original";
      photoRender();
    });

    $("photoReset").addEventListener("click", () => {
      $("photoPreset").value = "custom";
      photoSet(photoDefaults);
      status.textContent = "Settings reset.";
    });

    $("photoSave").addEventListener("click", () => {
      if (!photoImage) return;

      photoBeforeMode = false;
      photoRender();
      status.textContent = "Preparing your enhanced photo...";

      const format = $("photoFormat").value;
      const extension = format === "image/png" ? "png" :
        format === "image/webp" ? "webp" : "jpg";

      canvas.toBlob(blob => {
        if (!blob) {
          status.textContent = "Export failed. Try another format.";
          return;
        }

        if (photoDownloadURL) URL.revokeObjectURL(photoDownloadURL);
        photoDownloadURL = URL.createObjectURL(blob);

        download.href = photoDownloadURL;
        download.download = "kk-studio-enhanced." + extension;
        download.hidden = false;
        status.textContent = "Enhanced photo is ready to download.";
      }, format, 0.94);
    });
  }

  // ---------------- VIDEO ENHANCER ----------------

  const videoFile = $("videoFile");

  if (videoFile) {
    const video = $("videoPreview");
    const canvas = $("videoCanvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const editor = $("videoEditor");
    const status = $("videoStatus");
    const exportButton = $("videoExport");
    const download = $("videoDownload");

    const videoIds = [
      "videoBrightness", "videoContrast", "videoSaturation",
      "videoWarmth", "videoHighlights", "videoShadows"
    ];

    const videoDefaults = {
      videoBrightness: 100, videoContrast: 100,
      videoSaturation: 100, videoWarmth: 0,
      videoHighlights: 0, videoShadows: 0
    };

    const videoAuto = {
      videoBrightness: 106, videoContrast: 112,
      videoSaturation: 112, videoWarmth: 5,
      videoHighlights: 10, videoShadows: 18
    };

    let videoURL = null;
    let videoDownloadURL = null;
    let recording = false;
    let recorder = null;
    let chunks = [];
    let animationId = null;
    let videoBeforeMode = false;
    let previewFrameId = null;

    function videoValues() {
      const values = {};
      videoIds.forEach(id => values[id] = Number($(id).value));
      return values;
    }

    function videoUpdateLabels() {
      videoIds.forEach(id => {
        const output = $(id + "Value");
        if (!output) return;
        const value = Number($(id).value);
        output.textContent =
          ["videoBrightness", "videoContrast", "videoSaturation"].includes(id)
            ? value + "%"
            : (value > 0 ? "+" : "") + value;
      });
    }

    function videoDrawFrame() {
      if (!video.videoWidth || !video.videoHeight) return;

      const values = videoBeforeMode ? videoDefaults : videoValues();

      const brightness = values.videoBrightness;
      const contrast = values.videoContrast;
      const saturation = values.videoSaturation;
      const warmth = values.videoWarmth;
      const highlights = values.videoHighlights / 100;
      const shadows = values.videoShadows / 100;

      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";

      if (warmth !== 0 || highlights !== 0 || shadows !== 0) {
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = frame.data;

        for (let i = 0; i < data.length; i += 4) {
          let r = data[i];
          let g = data[i + 1];
          let b = data[i + 2];

          r += warmth * 0.65;
          b -= warmth * 0.65;

          const lum = (r + g + b) / 3;
          const shadow = 1 - lum / 255;
          const highlight = lum / 255;
          const change =
            shadows * 85 * shadow * shadow -
            highlights * 85 * highlight * highlight;

          data[i] = Math.max(0, Math.min(255, r + change));
          data[i + 1] = Math.max(0, Math.min(255, g + change));
          data[i + 2] = Math.max(0, Math.min(255, b + change));
        }

        ctx.putImageData(frame, 0, 0);
      }
    }

    // Live canvas preview: actual original/enhanced frames.
    function videoPreviewLoop() {
      if (!video.videoWidth) {
        previewFrameId = requestAnimationFrame(videoPreviewLoop);
        return;
      }

      if (!recording) videoDrawFrame();
      previewFrameId = requestAnimationFrame(videoPreviewLoop);
    }

    function videoSet(values) {
      videoIds.forEach(id => {
        if (values[id] !== undefined) $(id).value = values[id];
      });

      videoBeforeMode = false;
      $("videoBefore").textContent = "Show Original";
      videoUpdateLabels();
      videoDrawFrame();
    }

    function stopRecording() {
      if (!recording) return;

      recording = false;
      cancelAnimationFrame(animationId);

      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
      }
    }

    videoFile.addEventListener("change", () => {
      const file = videoFile.files[0];
      if (!file) return;

      if (!file.type.startsWith("video/")) {
        status.textContent = "Please choose a valid video.";
        return;
      }

      if (videoURL) URL.revokeObjectURL(videoURL);
      if (videoDownloadURL) URL.revokeObjectURL(videoDownloadURL);

      download.hidden = true;
      videoURL = URL.createObjectURL(file);
      video.src = videoURL;
      video.hidden = false;

      video.onloadedmetadata = () => {
        const maxWidth = 1280;
        const scale = Math.min(1, maxWidth / video.videoWidth);

        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);

        editor.hidden = false;
        videoSet(videoDefaults);

        // Use canvas as the visible enhanced/original preview.
        canvas.hidden = false;
        video.style.display = "none";

        video.drawPreviewReady = true;
        videoPreviewLoop();

        status.textContent = "Video ready. Try Auto Improve or adjust settings.";
      };

      video.onerror = () => {
        status.textContent = "This video format could not be opened by your browser.";
      };
    });

    videoIds.forEach(id => {
      $(id).addEventListener("input", () => {
        videoUpdateLabels();
        videoBeforeMode = false;
        $("videoBefore").textContent = "Show Original";
        videoDrawFrame();
      });
    });

    // Auto Improve button; created if missing from HTML.
    let autoButton = $("videoAuto");

    if (!autoButton) {
      autoButton = document.createElement("button");
      autoButton.id = "videoAuto";
      autoButton.type = "button";
      autoButton.textContent = "Auto Improve";
      autoButton.className = "primary-btn";

      const beforeButton = $("videoBefore");
      if (beforeButton && beforeButton.parentNode) {
        beforeButton.parentNode.insertBefore(autoButton, beforeButton);
      } else {
        editor.insertBefore(autoButton, editor.firstChild);
      }
    }

    autoButton.addEventListener("click", () => {
      videoSet(videoAuto);
      status.textContent = "Auto Improve applied. You can adjust the settings manually.";
    });

    $("videoBefore").addEventListener("click", () => {
      videoBeforeMode = !videoBeforeMode;
      $("videoBefore").textContent =
        videoBeforeMode ? "Show Enhanced" : "Show Original";
      videoDrawFrame();
    });

    $("videoReset").addEventListener("click", () => {
      videoSet(videoDefaults);
      status.textContent = "Settings reset.";
    });

    exportButton.addEventListener("click", async () => {
      if (!video.videoWidth || !video.videoHeight) {
        status.textContent = "Please load a video first.";
        return;
      }

      if (!window.MediaRecorder || !canvas.captureStream) {
        status.textContent = "Video export is not supported by this browser.";
        return;
      }

      if (recording) return;

      videoBeforeMode = false;
      $("videoBefore").textContent = "Show Original";
      videoUpdateLabels();

      video.currentTime = 0;

      try {
        await video.play();
      } catch (error) {
        status.textContent = "Could not play this video. Tap play once and try again.";
        return;
      }

      videoDrawFrame();

      const videoStream = canvas.captureStream(30);
      const tracks = [...videoStream.getVideoTracks()];

      if (typeof video.captureStream === "function") {
        try {
          const sourceStream = video.captureStream();
          sourceStream.getAudioTracks().forEach(track => tracks.push(track));
        } catch (error) {}
      }

      const outputStream = new MediaStream(tracks);
      const mimeTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm"
      ];

      const mimeType = mimeTypes.find(type => MediaRecorder.isTypeSupported(type));

      if (!mimeType) {
        outputStream.getTracks().forEach(track => track.stop());
        video.pause();
        status.textContent = "This browser does not support WebM video export.";
        return;
      }

      chunks = [];

      try {
        recorder = new MediaRecorder(outputStream, { mimeType });
      } catch (error) {
        outputStream.getTracks().forEach(track => track.stop());
        video.pause();
        status.textContent = "Could not start video export on this device.";
        return;
      }

      recorder.ondataavailable = event => {
        if (event.data && event.data.size) chunks.push(event.data);
      };

      recorder.onerror = () => {
        status.textContent = "Video export failed. Try a shorter or smaller video.";
      };

      recorder.onstop = () => {
        outputStream.getTracks().forEach(track => track.stop());
        video.pause();

        if (chunks.length === 0) {
          status.textContent = "No video data was created. Please try again.";
          exportButton.disabled = false;
          exportButton.textContent = "Process & Export Video";
          return;
        }

        const blob = new Blob(chunks, { type: mimeType });

        if (videoDownloadURL) URL.revokeObjectURL(videoDownloadURL);
        videoDownloadURL = URL.createObjectURL(blob);

        download.href = videoDownloadURL;
        download.download = "kk-studio-enhanced.webm";
        download.hidden = false;

        exportButton.disabled = false;
        exportButton.textContent = "Process & Export Video";
        status.textContent = "Enhanced video is ready. Download the WebM file.";
      };

      recorder.start(1000);
      recording = true;

      exportButton.disabled = true;
      exportButton.textContent = "Processing Video...";
      status.textContent = "Processing video. Keep this page open until export finishes.";

      function exportLoop() {
        if (!recording) return;

        videoDrawFrame();

        if (video.ended) {
          stopRecording();
          return;
        }

        animationId = requestAnimationFrame(exportLoop);
      }

      exportLoop();
    });

    video.addEventListener("ended", () => {
      if (recording) stopRecording();
    });

    window.addEventListener("beforeunload", () => {
      if (videoURL) URL.revokeObjectURL(videoURL);
      if (videoDownloadURL) URL.revokeObjectURL(videoDownloadURL);
      if (recording) stopRecording();
      if (previewFrameId) cancelAnimationFrame(previewFrameId);
    });
  }
})();
