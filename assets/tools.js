(()=>{
const $=s=>document.querySelector(s);
const file=$("#file"),run=$("#run"),status=$("#status");
const controls=$("#controls"),preview=$("#preview"),dl=$("#download");
if(!run)return;

let output=null;
const page=location.pathname.split("/").pop().replace(".html","");
const set=s=>status.textContent=s;
const control=h=>controls.innerHTML=h;

const download=(blob,name)=>{
  if(output)URL.revokeObjectURL(output);
  output=URL.createObjectURL(blob);
  dl.href=output;
  dl.download=name;
  dl.classList.remove("hidden");
  set("Done. Your file is ready to download.");
};

file?.addEventListener("change",()=>{
  dl?.classList.add("hidden");
  preview.innerHTML="";
  set(file.files[0]?"Selected: "+file.files[0].name:"Select a file.");
});

if(page==="photo-enhancer")control(`
<label class="label">Brightness
<input class="field" id="bright" type="range" min="50" max="160" value="110"></label>
<label class="label">Contrast
<input class="field" id="contrast" type="range" min="50" max="180" value="110"></label>
<label class="label">Saturation
<input class="field" id="sat" type="range" min="0" max="200" value="110"></label>`);

if(page==="image-resizer")control(`
<label class="label">Width (px)<input class="field" id="w" type="number" min="1" max="10000" value="800"></label>
<label class="label">Height (px)<input class="field" id="h" type="number" min="1" max="10000" value="600"></label>`);

if(page==="image-size-converter")control(`
<label class="label">Output format
<select class="field" id="fmt">
<option value="image/png">PNG</option>
<option value="image/jpeg">JPEG</option>
<option value="image/webp">WebP</option>
</select></label>`);

if(page==="audio-cutter")control(`
<label class="label">Start seconds<input class="field" id="start" type="number" min="0" step=".1" value="0"></label>
<label class="label">End seconds<input class="field" id="end" type="number" min="0" step=".1" value="10"></label>`);

if(page==="text-to-speech"){
  control(`
  <label class="label">Text
  <textarea class="field" id="speechText" rows="6" placeholder="Type something to read aloud"></textarea></label>
  <label class="label">Voice<select class="field" id="voice"></select></label>`);
  const v=$("#voice");
  function loadVoices(){
    v.innerHTML="";
    speechSynthesis.getVoices().forEach((x,i)=>{
      v.add(new Option(x.name+" ("+x.lang+")",i));
    });
  }
  if("speechSynthesis" in window){
    loadVoices();
    speechSynthesis.onvoiceschanged=loadVoices;
  }
}

if(page==="any-file-to-pdf"){
  control('<p class="muted">Supported formats: PNG, JPEG, WebP and plain text (.txt). Other formats are not supported.</p>');
}

if(page==="audio-enhancer"){
  control(`
  <label class="label">Playback volume
  <input class="field" id="vol" type="range" min="0" max="2" step=".1" value="1"></label>
  <p class="muted">Playback volume adjustment only. No enhanced audio download is created.</p>`);
  file.addEventListener("change",()=>{
    if(!file.files[0])return;
    const a=document.createElement("audio");
    a.controls=true;
    a.src=URL.createObjectURL(file.files[0]);
    a.style.width="100%";
    preview.replaceChildren(a);
    $("#vol").addEventListener("input",()=>a.volume=Number($("#vol").value));
  });
}

run.addEventListener("click",async()=>{
try{
  if(page==="text-to-speech"){
    const t=$("#speechText").value.trim();
    if(!t)return set("Enter some text first.");
    if(!("speechSynthesis" in window))return set("Speech is not supported in this browser.");
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(t);
    const voices=speechSynthesis.getVoices();
    u.voice=voices[Number($("#voice").value)]||null;
    speechSynthesis.speak(u);
    return set("Speaking. Use your device/browser controls to stop.");
  }

  if(!file || !file.files[0])return set("Please choose a file first.");
  const f=file.files[0];
  set("Processing...");

  if(page==="image-to-base64"){
    const reader=new FileReader();
    reader.onload=()=>{
      const ta=document.createElement("textarea");
      ta.className="field";
      ta.rows=8;
      ta.value=reader.result;
      preview.replaceChildren(ta);
      download(new Blob([reader.result],{type:"text/plain"}),"image-base64.txt");
    };
    reader.readAsDataURL(f);
    return;
  }

  if(["photo-enhancer","image-resizer","image-size-converter"].includes(page)){
    const img=new Image();
    const url=URL.createObjectURL(f);
    img.onload=()=>{
      const c=document.createElement("canvas");
      let w=img.naturalWidth,h=img.naturalHeight;
      if(page==="image-resizer"){
        w=Math.max(1,Number($("#w").value));
        h=Math.max(1,Number($("#h").value));
      }
      c.width=w;c.height=h;
      const x=c.getContext("2d");
      if(page==="photo-enhancer"){
        x.filter=`brightness(${$("#bright").value}%) contrast(${$("#contrast").value}%) saturate(${$("#sat").value}%)`;
      }
      x.drawImage(img,0,0,w,h);
      preview.replaceChildren(c);
      c.className="preview";
      const mime=page==="image-size-converter"?$("#fmt").value:"image/png";
      c.toBlob(b=>{
        if(!b)return set("Could not create the converted image.");
        download(b,"kk-studio-image."+({"image/jpeg":"jpg","image/webp":"webp","image/png":"png"}[mime]));
      },mime,.92);
      URL.revokeObjectURL(url);
    };
    img.onerror=()=>set("Could not read this image.");
    img.src=url;
    return;
  }

  if(page==="any-file-to-pdf"){
    if(!window.jspdf){
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    }
    const PDF=window.jspdf.jsPDF;
    const pdf=new PDF();

    if(f.type.startsWith("image/")){
      const data=await readData(f);
      const props=pdf.getImageProperties(data);
      const w=190,h=props.height*190/props.width;
      const format=f.type==="image/png"?"PNG":"JPEG";
      pdf.addImage(data,format,10,10,w,h);
    }else if(f.type==="text/plain"){
      const txt=await f.text();
      const lines=pdf.splitTextToSize(txt,180);
      let y=15;
      for(const line of lines){
        if(y>280){pdf.addPage();y=15;}
        pdf.text(line,15,y);
        y+=7;
      }
    }else{
      return set("Unsupported format. Use an image or .txt file.");
    }
    download(pdf.output("blob"),"KK-Studio.pdf");
    return;
  }

  if(["video-to-audio","audio-converter","audio-cutter"].includes(page)){
    return set("Real audio conversion/cutting engine is not connected yet. No fake output has been created.");
  }

}catch(e){
  set("Could not process this file: "+(e.message||"unknown error"));
}
});

function readData(f){
  return new Promise((resolve,reject)=>{
    const x=new FileReader();
    x.onload=()=>resolve(x.result);
    x.onerror=reject;
    x.readAsDataURL(f);
  });
}

function loadScript(src){
  return new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src=src;s.onload=resolve;s.onerror=reject;
    document.head.append(s);
  });
}
})();
