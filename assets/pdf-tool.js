(()=>{
const $=id=>document.getElementById(id);

const picker=$("file");
const addBtn=$("addPhotos");
const createBtn=$("run");
const status=$("status");
const list=$("photoList");
const preview=$("preview");
const download=$("download");
const openPdf=$("openPdf");

let selectedFiles=[];
let pdfUrl=null;
let busy=false;

const setStatus=text=>status.textContent=text;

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
      file.type==="text/plain" || name.endsWith(".txt");

    if(!validImage && !validText)continue;

    selectedFiles.push(file);
    added++;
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

async function loadPDFLibrary(){
  if(window.jspdf)return;

  await new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
    script.onload=resolve;
    script.onerror=()=>reject(new Error("PDF library could not load. Check your internet connection."));
    document.head.appendChild(script);
  });

  if(!window.jspdf)throw new Error("PDF library unavailable.");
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

async function addImage(pdf,file,isFirst){
  let data=await readData(file);
  const name=file.name.toLowerCase();

  let format;

  if(file.type==="image/png" || name.endsWith(".png")){
    format="PNG";
  }else if(file.type==="image/webp" || name.endsWith(".webp")){
    const converted=await imageData(data);
    data=converted.data;
    format="PNG";
  }else{
    format="JPEG";
  }

  const props=pdf.getImageProperties(data);
  const orientation=props.width>props.height?"landscape":"portrait";

  if(!isFirst){
    pdf.addPage($("#pdfSize").value,orientation);
  }

  const pageWidth=pdf.internal.pageSize.getWidth();
  const pageHeight=pdf.internal.pageSize.getHeight();

  const margin=7;
  const maxWidth=pageWidth-margin*2;
  const maxHeight=pageHeight-margin*2;

  const ratio=Math.min(
    maxWidth/props.width,
    maxHeight/props.height
  );

  const width=props.width*ratio;
  const height=props.height*ratio;

  const x=(pageWidth-width)/2;
  const y=(pageHeight-height)/2;

  pdf.addImage(data,format,x,y,width,height);
}

async function addText(pdf,file,isFirst){
  const text=await file.text();
  const orientation="portrait";

  if(!isFirst){
    pdf.addPage($("#pdfSize").value,orientation);
  }

  const lines=pdf.splitTextToSize(text,180);
  let y=15;

  for(const line of lines){
    if(y>280){
      pdf.addPage($("#pdfSize").value,"portrait");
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

      setStatus("Processing "+(i+1)+" of "+selectedFiles.length+": "+file.name);

      if(file.type.startsWith("image/") ||
         /\.(png|jpe?g|webp)$/i.test(name)){

        if(!pdf){
          const data=await readData(file);
          const converted=await imageData(data);
          const orientation=converted.width>converted.height?"landscape":"portrait";

          pdf=new PDF({
            orientation,
            unit:"mm",
            format:$("#pdfSize").value,
            compress:true
          });

          const props=pdf.getImageProperties(converted.data);
          const pw=pdf.internal.pageSize.getWidth();
          const ph=pdf.internal.pageSize.getHeight();
          const margin=7;
          const ratio=Math.min((pw-2*margin)/props.width,(ph-2*margin)/props.height);
          const w=props.width*ratio;
          const h=props.height*ratio;

          pdf.addImage(converted.data,"PNG",(pw-w)/2,(ph-h)/2,w,h);
        }else{
          await addImage(pdf,file,false);
        }

        pages++;
      }else if(file.type==="text/plain" || name.endsWith(".txt")){
        if(!pdf){
          pdf=new PDF({
            orientation:"portrait",
            unit:"mm",
            format:$("#pdfSize").value
          });
        }

        await addText(pdf,file,pages===0);
        pages++;
      }else{
        throw new Error("Unsupported file: "+file.name);
      }
    }

    if(!pdf)throw new Error("No supported files found.");

    const blob=pdf.output("blob");
    pdfUrl=URL.createObjectURL(blob);

    download.href=pdfUrl;
    download.download="KK-Studio.pdf";
    download.classList.remove("hidden");

    openPdf.href=pdfUrl;
    openPdf.target="_blank";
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
    note.textContent="PDF ready: "+pages+" page(s). On phones that don't support embedded PDF viewing, tap Open PDF.";

    preview.replaceChildren(heading,frame,note);
    setStatus("PDF successfully created! "+pages+" page(s).");

  }catch(error){
    setStatus("Error: "+error.message);
  }finally{
    busy=false;
    createBtn.disabled=false;
  }
});
})();
