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
  if(output){URL.revokeObjectURL(output);output=null;}
  dl?.classList.add("hidden");
  preview.innerHTML="";
  if(page==="any-file-to-pdf" && file.files.length>1){
    set(file.files.length+" files selected.");
  }else{
    set(file.files[0]?"Selected: "+file.files[0].name:"Select a file.");
  }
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
  control(`
  <p class="muted">Select multiple photos to create one PDF. Each photo will appear on a separate A4 page.</p>
  <label class="label">Page size
  <select class="field" id="pdfSize">
    <option value="a4">A4</option>
    <option value="letter">Letter</option>
  </select></label>
  <p class="muted">Images are fitted inside the page while preserving their proportions.</p>
  <div id="pdfFileList"></div>
  `);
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

if(page==="any-file-to-pdf"){
  file?.addEventListener("change",()=>{
    const list=$("#pdfFileList");
    if(!list)return;
    list.innerHTML="";
    [...file.files].forEach((f,i)=>{
      const item=document.createElement("p");
      item.className="muted";
      item.textContent=(i+1)+". "+f.name;
      list.append(item);
    });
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

  if(!file || !file.files.length)return set("Please choose a file first.");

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
    const files=[...file.files];
    if(!files.length)return set("Select at least one file.");

    if(!window.jspdf){
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    }

    const PDF=window.jspdf.jsPDF;
    const size=$("#pdfSize")?.value||"a4";
    let pdf=null;
    let pageCount=0;

    for(let i=0;i<files.length;i++){
      const current=files[i];
      const name=current.name.toLowerCase();
      const isPNG=current.type==="image/png"||name.endsWith(".png");
      const isJPG=current.type==="image/jpeg"||name.endsWith(".jpg")||name.endsWith(".jpeg");
      const isWEBP=current.type==="image/webp"||name.endsWith(".webp");
      const isTXT=current.type==="text/plain"||name.endsWith(".txt");

      if(isPNG||isJPG||isWEBP){
        set("Adding photo "+(i+1)+" of "+files.length+"...");

        let data=await readData(current);
        let format=isPNG?"PNG":"JPEG";

        if(isWEBP){
          const converted=await convertImageToPNG(data);
          data=converted.data;
          format="PNG";
        }

        const props=pdf
          ?pdf.getImageProperties(data)
          :await getImageDimensions(data,PDF,size);

        const orientation=props.width>props.height?"landscape":"portrait";

        if(!pdf){
          pdf=new PDF({orientation,unit:"mm",format:size,compress:true});
        }else{
          pdf.addPage(size,orientation);
        }

        const pageWidth=pdf.internal.pageSize.getWidth();
        const pageHeight=pdf.internal.pageSize.getHeight();
        const margin=8;
        const maxWidth=pageWidth-margin*2;
        const maxHeight=pageHeight-margin*2;

        const ratio=Math.min(maxWidth/props.width,maxHeight/props.height);
        const w=props.width*ratio;
        const h=props.height*ratio;
        const x=(pageWidth-w)/2;
        const y=(pageHeight-h)/2;

        pdf.addImage(data,format,x,y,w,h);
        pageCount++;
      }else if(isTXT){
        set("Adding text file "+(i+1)+"...");
        const txt=await current.text();

        if(!pdf){
          pdf=new PDF({orientation:"portrait",unit:"mm",format:size});
        }else{
          pdf.addPage(size,"portrait");
        }

        const lines=pdf.splitTextToSize(txt,180);
        let y=15;
        for(const line of lines){
          if(y>280){
            pdf.addPage(size,"portrait");
            y=15;
          }
          pdf.text(line,15,y);
          y+=7;
        }
        pageCount++;
      }else{
        throw new Error("Unsupported file: "+current.name);
      }
    }

    if(!pdf)return set("No supported files were selected.");

    const blob=pdf.output("blob");
    download(blob,"KK-Studio.pdf");

    const heading=document.createElement("h3");
    heading.textContent="PDF Preview";
    heading.style.marginTop="24px";

    const frame=document.createElement("iframe");
    frame.src=output;
    frame.title="Generated PDF preview";
    frame.style.width="100%";
    frame.style.height="600px";
    frame.style.border="1px solid #555";
    frame.style.borderRadius="12px";
    frame.style.marginTop="12px";

    const note=document.createElement("p");
    note.className="muted";
    note.textContent="PDF pages: "+pageCount+". If preview is not supported by your browser, use Download to open the PDF.";

    preview.replaceChildren(heading,frame,note);
    set("PDF created successfully. "+pageCount+" file(s) added.");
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
    s.src=src;
    s.onload=resolve;
    s.onerror=()=>reject(new Error("PDF library could not load. Check your internet connection."));
    document.head.append(s);
  });
}

function convertImageToPNG(data){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      const canvas=document.createElement("canvas");
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;
      canvas.getContext("2d").drawImage(img,0,0);
      resolve({
        data:canvas.toDataURL("image/png"),
        width:canvas.width,
        height:canvas.height
      });
    };
    img.onerror=()=>reject(new Error("Could not read one of the selected photos."));
    img.src=data;
  });
}

function getImageDimensions(data,PDF,size){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      resolve({width:img.naturalWidth,height:img.naturalHeight});
    };
    img.onerror=()=>reject(new Error("Could not read the selected image."));
    img.src=data;
  });
}
})();
