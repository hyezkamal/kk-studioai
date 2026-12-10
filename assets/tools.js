(()=>{
"use strict";

const $ = s => document.querySelector(s);

const file = $("#file");
const run = $("#run");
const status = $("#status");
const controls = $("#controls");
const preview = $("#preview");
const dl = $("#download");

if (!run) return;

const page = (
  document.body.dataset.page ||
  location.pathname.split("/").pop().replace(".html","")
).toLowerCase();

const set = message => {
  if (status) status.textContent = message;
};

file?.addEventListener("change",()=>{
  if (!file.files || !file.files[0]) {
    set("Choose a file to begin.");
    return;
  }

  const selected = file.files[0];
  set("Selected: " + selected.name);

  if (preview && selected.type.startsWith("image/")) {
    preview.src = URL.createObjectURL(selected);
    preview.hidden = false;
  }

  if (controls) controls.hidden = false;
});

run.addEventListener("click",async()=>{
  const selected = file?.files?.[0];

  if (!selected) {
    set("Please choose a file first.");
    return;
  }

  // Video to Audio is handled by its own page script.
  if (page === "video-to-audio") return;

  if ([
    "audio-converter",
    "audio-cutter"
  ].includes(page)) {
    set("Audio processing is handled by the dedicated tool.");
    return;
  }

  set("Processing...");

  try {
    if (page === "image-compressor") {
      const img = new Image();
      const url = URL.createObjectURL(selected);

      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img,0,0);

        canvas.toBlob(blob=>{
          if (!blob) {
            set("Image processing failed.");
            return;
          }

          const output = URL.createObjectURL(blob);
          if (dl) {
            dl.href = output;
            dl.download = "compressed-image.jpg";
            dl.hidden = false;
          }

          set("Image compressed successfully.");
          URL.revokeObjectURL(url);
        },"image/jpeg",0.75);
      };

      img.onerror = () => set("Could not load this image.");
      img.src = url;
      return;
    }

    set("This tool's processing engine is not connected yet.");

  } catch (error) {
    console.error(error);
    set("Processing failed. Please try again.");
  }
});

})();
