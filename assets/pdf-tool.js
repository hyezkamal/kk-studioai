(()=>{
"use strict";

const $=id=>document.getElementById(id);

const picker=$("file");
const addBtn=$("addPhotos");
const createBtn=$("run");
const status=$("status");
const list=$("photoList");
const preview=$("preview");
const download=$("download");
const openPdf=$("openPdf");

if(!picker||!addBtn||!createBtn||!status||!list||!preview||!download||!openPdf){
  console.error("KK Studio PDF tool: Required HTML elements are missing.");
  return;
}

let selectedFiles=[];
let pdfUrl=null;
let busy=false;

const setStatus=text=>status.textContent=text;
const pageSize=()=> $("pdfSize")?.value || "a4";

function clearPDF(){
  if(pdfUrl){
    URL.revokeObjectURL(pdfUrl);
    pdfUrl=null;
  }

  download.classList.add("hidden");
  openPdf.classList.add("hidden");
  preview.innerHTML="";
}

function renderFiles(){
  list.innerHTML="";

  const count=document.createElement("p");
  count.className="muted";
  count.textContent=selectedFiles.length+" photo/file(s) selected";
  list.appendChild(count);

  selectedFiles.forEach((file,index)=>{
    const item=document.createElement("div");
    item.className="pdf-item";

    const thumb=document.createElement("img");
    thumb.className="pdf-thumb";
    thumb.alt="Selected file preview";

    if(file.type.startsWith("image/")){
      thumb.src=URL.createObjectURL(file);
    }else{
      thumb.style.display="none";
    }

    const info=document.createElement("div");
    info.className="pdf-info";

    const name=document.createElement("div");
    name.textContent=file.name;

    const size=document.createElement("small");
    size.textContent=(file.size/1024/1024).toFixed(2)+" MB";

    info.append(name,size);

    const remove=document.createElement("button");
    remove.type="button";
    remove.textContent="Remove";
    remove.className="pdf-remove";

    remove.addEventListener("click",()=>{
      selectedFiles.splice(index,1);
      clearPDF();
      renderFiles();
      setStatus("File removed.");
    });

    item.append(thumb,info,remove);
    list.appendChild(item);
  });
}

function addFiles(files){
  let added=0;

  for(const file of files){
    const name=file.name.toLowerCase();

    const validImage=
      file.type.startsWith("image/") ||
      /\.(png|jpe?g|webp)$/i.test(name);

    const validText=
      file.type==="text/plain" ||
      name.endsWith(".txt");

    if(validImage||validText){
      selectedFiles.push(file);
      added++;
    }
  }

  if(added){
    clearPDF();
    renderFiles();
    setStatus(added+" file(s) added. Total: "+selectedFiles.length);
  }else{
    setStatus("Choose PNG, JPG, JPEG, WebP or TXT files.");
  }
}

picker.addEventListener("change",()=>{
  addFiles([...picker.files]);
  picker.value="";
});

addBtn.addEventListener("click",()=>{
  picker.click();
});

function loadPDFLibrary(){
  if(window.jspdf)return Promise.resolve();

  return new Promise((resolve,reject)=>{
    const script=document.createElement("script");

    script.src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

    script.onload=()=>{
      if(window.jspdf)resolve();
      else reject(new Error("PDF library unavailable."));
    };

    script.onerror=()=>{
      reject(new Error("PDF library could not load. Check your internet connection."));
    };

    document.head.appendChild(script);
  });
}

function readData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();

    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error("Could not read "+file.name));

    reader.readAsDataURL(file);
  });
}

function imageData(data){
  return new Promise((resolve,reject)=>{
    const img=new Image();

    img.onload=()=>{
      const canvas=document.createElement("canvas");
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;

      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,0,0);

      resolve({
        data:canvas.toDataURL("image/png"),
        width:canvas.width,
        height:canvas.height
      });
    };

    img.onerror=()=>reject(new Error("Could not decode an image."));
    img.src=data;
  });
}

async function addImage(pdf,file){
  let data=await readData(file);
  const name=file.name.toLowerCase();

  let format;

  if(file.type==="image/png"||name.endsWith(".png")){
    format="PNG";
  }else if(file.type==="image/webp"||name.endsWith(".webp")){
    const converted=await imageData(data);
    data=converted.data;
    format="PNG";
  }else{
    format="JPEG";
  }

  const props=pdf.getImageProperties(data);

  const orientation=
    props.width>props.height?"landscape":"portrait";

  pdf.addPage(pageSize(),orientation);

  const pageWidth=pdf.internal.pageSize.getWidth();
  const pageHeight=pdf.internal.pageSize.getHeight();

  const margin=7;

  const ratio=Math.min(
    (pageWidth-margin*2)/props.width,
    (pageHeight-margin*2)/props.height
  );

  const width=props.width*ratio;
  const height=props.height*ratio;

  const x=(pageWidth-width)/2;
  const y=(pageHeight-height)/2;

  pdf.addImage(data,format,x,y,width,height);
}

async function addText(pdf,file){
  pdf.addPage(pageSize(),"portrait");

  const text=await file.text();
  const lines=pdf.splitTextToSize(text,180);

  let y=15;

  for(const line of lines){
    if(y>280){
      pdf.addPage(pageSize(),"portrait");
      y=15;
    }

    pdf.text(line,15,y);
    y+=7;
  }
}

createBtn.addEventListener("click",async()=>{
  if(busy)return;

  if(!selectedFiles.length){
    setStatus("Please add photos or text files first.");
    return;
  }

  busy=true;
  createBtn.disabled=true;
  clearPDF();

  try{
    setStatus("Preparing PDF...");
    await loadPDFLibrary();

    const PDF=window.jspdf.jsPDF;
    let pdf=null;
    let pages=0;

    for(let i=0;i<selectedFiles.length;i++){
      const file=selectedFiles[i];
      const name=file.name.toLowerCase();

      setStatus(
        "Processing "+(i+1)+" of "+selectedFiles.length+
        ": "+file.name
      );

      const isImage=
        file.type.startsWith("image/")||
        /\.(png|jpe?g|webp)$/i.test(name);

      const isText=
        file.type==="text/plain"||
        name.endsWith(".txt");

      if(isImage){
        if(!pdf){
          let data=await readData(file);
          let format;

          if(file.type==="image/png"||name.endsWith(".png")){
            format="PNG";
          }else if(file.type==="image/webp"||name.endsWith(".webp")){
            const converted=await imageData(data);
            data=converted.data;
            format="PNG";
          }else{
            format="JPEG";
          }

          const props=await new Promise((resolve,reject)=>{
            const img=new Image();

            img.onload=()=>resolve({
              width:img.naturalWidth,
              height:img.naturalHeight
            });

            img.onerror=()=>reject(new Error("Could not read "+file.name));
            img.src=data;
          });

          const orientation=
            props.width>props.height?"landscape":"portrait";

          pdf=new PDF({
            orientation,
            unit:"mm",
            format:pageSize(),
            compress:true
          });

          const pageWidth=pdf.internal.pageSize.getWidth();
          const pageHeight=pdf.internal.pageSize.getHeight();
          const margin=7;

          const ratio=Math.min(
            (pageWidth-margin*2)/props.width,
            (pageHeight-margin*2)/props.height
          );

          const width=props.width*ratio;
          const height=props.height*ratio;

          pdf.addImage(
            data,
            format,
            (pageWidth-width)/2,
            (pageHeight-height)/2,
            width,
            height
          );
        }else{
          await addImage(pdf,file);
        }

        pages++;

      }else if(isText){
        if(!pdf){
          pdf=new PDF({
            orientation:"portrait",
            unit:"mm",
            format:pageSize()
          });

          await addText(pdf,file);
        }else{
          await addText(pdf,file);
        }

        pages++;

      }else{
        throw new Error("Unsupported file: "+file.name);
      }
    }

    if(!pdf){
      throw new Error("No supported files found.");
    }

    const blob=pdf.output("blob");
    pdfUrl=URL.createObjectURL(blob);

    download.href=pdfUrl;
    download.download="KK-Studio.pdf";
    download.classList.remove("hidden");

    openPdf.href=pdfUrl;
    openPdf.target="_blank";
    openPdf.rel="noopener";
    openPdf.classList.remove("hidden");

    const heading=document.createElement("h3");
    heading.textContent="Your PDF Preview";

    const frame=document.createElement("iframe");
    frame.src=pdfUrl;
    frame.title="KK Studio PDF Preview";
    frame.style.width="100%";
    frame.style.height="650px";
    frame.style.background="#fff";
    frame.style.border="1px solid #777";
    frame.style.borderRadius="12px";

    const note=document.createElement("p");
    note.className="muted";
    note.textContent=
      "PDF ready: "+pages+
      " file(s) added. If preview does not open on your phone, tap Open PDF.";

    preview.replaceChildren(heading,frame,note);

    setStatus("PDF successfully created! "+pages+" file(s).");

  }catch(error){
    console.error(error);
    setStatus("Error: "+error.message);

  }finally{
    busy=false;
    createBtn.disabled=false;
  }
});

})();
