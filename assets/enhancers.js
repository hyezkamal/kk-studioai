(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const photo = $("photoFile");
  if (photo) initPhotoEnhancer();

  const video = $("videoFile");
  if (video) initVideoEnhancer();

  function initPhotoEnhancer() {
    const input = $("photoFile");
    const image = $("photoPreview");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    const ids = ["photoBrightness", "photoContrast", "photoSaturation", "photoWarmth"];
    const defaults = {
      photoBrightness: 100,
      photoContrast: 100,
      photoSaturation: 100,
      photoWarmth: 0
    };

    let originalImage = null;
    let beforeMode = false;

    const status = (message) => {
      $("photoStatus").textContent = message;
    };

    function values() {
      return Object.fromEntries(ids.map((id) => [
        id,
        Number($(id).value)
      ]));
    }

    function filterString(v) {
      return `brightness(${v.photoBrightness}%) contrast(${v.photoContrast}%) saturate(${v.photoSaturation}%) sepia(${v.photoWarmth}%)`;
    }

    function updateLabels() {
      ids.forEach((id) => {
        const output = $(id + "Value");
        if (output) {
          output.textContent = $(id).value +
            (id === "photoWarmth" ? "%" : "%");
        }
      });
    }

    function renderPreview() {
      if (!originalImage) return;

      image.style.filter = beforeMode ? "none" : filterString(values());
      updateLabels();
    }

    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      if (!file) return;

      if (!file.type.startsWith("image/")) {
        status("Please choose an image file.");
        return;
      }

      if (file.size > 25 * 1024 * 1024) {
        status("Image is too large. Please choose an image under 25 MB.");
        input.value = "";
        return;
      }

      const url = URL.createObjectURL(file);
      const newImage = new Image();

      newImage.onload = () => {
        if (originalImage && image.dataset.url) {
          URL.revokeObjectURL(image.dataset.url);
        }

        originalImage = newImage;
        image.dataset.url = url;
        image.src = url;
        image.hidden = false;

        $("photoEditor").hidden = false;
        $("photoDownload").hidden = true;
        beforeMode = false;

        ids.forEach((id) => {
          $(id).value = defaults[id];
        });

        renderPreview();
        status("Image ready. Adjust the sliders to see the live preview.");
      };

      newImage.onerror = () => {
        URL.revokeObjectURL(url);
        status("Could not open this image.");
      };

      newImage.src = url;
    });

    ids.forEach((id) => {
      $(id).addEventListener("input", () => {
        beforeMode = false;
        renderPreview();
      });
    });

    $("photoAuto").addEventListener("click", () => {
      if (!originalImage) return;

      $("photoBrightness").value = 106;
      $("photoContrast").value = 112;
      $("photoSaturation").value = 112;
      $("photoWarmth").value = 0;

      beforeMode = false;
      renderPreview();
      status("Auto Improve applied. You can still adjust every slider.");
    });

    $("photoBefore").addEventListener("click", () => {
      if (!originalImage) return;

      beforeMode = !beforeMode;
      renderPreview();

      $("photoBefore").textContent = beforeMode
        ? "Show Edited"
        : "Before / After";

      status(beforeMode
        ? "Showing original image."
        : "Showing edited preview.");
    });

    $("photoReset").addEventListener("click", () => {
      if (!originalImage) return;

      ids.forEach((id) => {
        $(id).value = defaults[id];
      });

      beforeMode = false;
      $("photoBefore").textContent = "Before / After";
      renderPreview();
      status("All adjustments reset.");
    });

    $("photoSave").addEventListener("click", () => {
      if (!originalImage) {
        status("Choose an image first.");
        return;
      }

      const width = originalImage.naturalWidth;
      const height = originalImage.naturalHeight;

      if (!width || !height || width * height > 40000000) {
        status("This image is too large to process on this device.");
        return;
      }

      canvas.width = width;
      canvas.height = height;

      ctx.clearRect(0, 0, width, height);
      ctx.filter = beforeMode ? "none" : filterString(values());
      ctx.drawImage(originalImage, 0, 0, width, height);
      ctx.filter = "none";

      canvas.toBlob((blob) => {
        if (!blob) {
          status("Could not export this image.");
          return;
        }

        const url = URL.createObjectURL(blob);
        const link = $("photoDownload");

        if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);

        link.href = url;
        link.dataset.url = url;
        link.download = "kk-studio-enhanced.png";
        link.hidden = false;
        link.textContent = "Download Enhanced Photo";

        status("Your edited photo is ready to download.");
      }, "image/png");
    });
  }

  function initVideoEnhancer() {
    const input = $("videoFile");
    const preview = $("videoPreview");
    const canvas = $("videoCanvas");
    const ctx = canvas.getContext("2d");
    const status = $("videoStatus");

    let sourceUrl = null;
    let animationId = null;
    let recording = null;
    let chunks = [];
    let originalWidth = 0;
    let originalHeight = 0;
    let beforeMode = false;

    const settingIds = [
      "videoBrightness",
      "videoContrast",
      "videoSaturation"
    ];

    function say(message) {
      status.textContent = message;
    }

    function currentFilter() {
      if (beforeMode) return "none";

      return `brightness(${$("videoBrightness").value}%) contrast(${$("videoContrast").value}%) saturate(${$("videoSaturation").value}%)`;
    }

    function updatePreview() {
      preview.style.filter = currentFilter();

      settingIds.forEach((id) => {
        const output = $(id + "Value");
        if (output) output.textContent = $(id).value + "%";
      });
    }

    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      if (!file) return;

      if (!file.type.startsWith("video/")) {
        say("Please choose a video file.");
        input.value = "";
        return;
      }

      if (file.size > 300 * 1024 * 1024) {
        say("Please choose a video under 300 MB.");
        input.value = "";
        return;
      }

      if (sourceUrl) URL.revokeObjectURL(sourceUrl);

      sourceUrl = URL.createObjectURL(file);
      preview.src = sourceUrl;
      preview.hidden = false;
      $("videoEditor").hidden = false;
      $("videoDownload").hidden = true;

      say("Loading video...");
    });

    preview.addEventListener("loadedmetadata", () => {
      originalWidth = preview.videoWidth;
      originalHeight = preview.videoHeight;

      if (!originalWidth || !originalHeight) {
        say("This video format could not be read by your browser.");
        return;
      }

      say(`Video ready: ${originalWidth} × ${originalHeight}`);
      updatePreview();
    });

    settingIds.forEach((id) => {
      $(id).addEventListener("input", () => {
        beforeMode = false;
        $("videoBefore").textContent = "Before / After";
        updatePreview();
      });
    });

    $("videoBefore").addEventListener("click", () => {
      beforeMode = !beforeMode;
      $("videoBefore").textContent = beforeMode
        ? "Show Edited"
        : "Before / After";
      updatePreview();
    });

    $("videoReset").addEventListener("click", () => {
      $("videoBrightness").value = 100;
      $("videoContrast").value = 100;
      $("videoSaturation").value = 100;
      beforeMode = false;
      $("videoBefore").textContent = "Before / After";
      updatePreview();
      say("Video adjustments reset.");
    });

    function drawFrame() {
      if (!preview.videoWidth || preview.readyState < 2) {
        animationId = requestAnimationFrame(drawFrame);
        return;
      }

      if (canvas.width !== preview.videoWidth ||
          canvas.height !== preview.videoHeight) {
        canvas.width = preview.videoWidth;
        canvas.height = preview.videoHeight;
      }

      ctx.filter = currentFilter();
      ctx.drawImage(preview, 0, 0, canvas.width, canvas.height);
      ctx.filter = "none";

      animationId = requestAnimationFrame(drawFrame);
    }

    $("videoExport").addEventListener("click", async () => {
      if (!preview.src || !originalWidth || !originalHeight) {
        say("Choose a video first.");
        return;
      }

      if (!window.MediaRecorder ||
          !canvas.captureStream ||
          !HTMLCanvasElement.prototype.captureStream) {
        say("Video export is not supported by this browser. Try an updated browser on a supported device.");
        return;
      }

      if (recording) {
        say("An export is already running.");
        return;
      }

      const mimeTypes = [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm"
      ];

      const mimeType = mimeTypes.find((type) =>
        MediaRecorder.isTypeSupported(type)
      );

      if (!mimeType) {
        say("This browser does not support the required video export format.");
        return;
      }

      const stream = canvas.captureStream(30);

      try {
        const sourceStream = preview.captureStream
          ? preview.captureStream()
          : preview.mozCaptureStream
            ? preview.mozCaptureStream()
            : null;

        if (sourceStream) {
          sourceStream.getAudioTracks().forEach((track) => {
            stream.addTrack(track);
          });
        }
      } catch (error) {
        console.warn("Audio track could not be added:", error);
      }

      chunks = [];

      try {
        recording = new MediaRecorder(stream, { mimeType });
      } catch (error) {
        stream.getTracks().forEach((track) => track.stop());
        recording = null;
        say("Could not start video export on this device.");
        return;
      }

      recording.ondataavailable = (event) => {
        if (event.data && event.data.size) chunks.push(event.data);
      };

      recording.onerror = () => {
        say("Video export failed. Try a shorter or smaller video.");
      };

      recording.onstop = () => {
        cancelAnimationFrame(animationId);
        stream.getTracks().forEach((track) => track.stop());

        const blob = new Blob(chunks, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = $("videoDownload");

        if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);

        link.href = url;
        link.dataset.url = url;
        link.download = "kk-studio-enhanced.webm";
        link.hidden = false;
        link.textContent = "Download Enhanced Video";

        recording = null;
        say("Export complete. Your video is ready to download.");
      };

      try {
        preview.pause();
        preview.currentTime = 0;
        beforeMode = false;
        updatePreview();

        await preview.play();

        drawFrame();
        recording.start(1000);

        say("Processing video locally. Keep this page open until export finishes.");

        preview.onended = () => {
          if (recording && recording.state !== "inactive") {
            recording.stop();
          }
        };
      } catch (error) {
        if (recording && recording.state !== "inactive") {
          recording.stop();
        }

        say("Could not play this video for export. Check browser support.");
      }
    });
  }
})();
