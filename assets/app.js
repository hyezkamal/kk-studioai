const $=s=>document.querySelector(s);
const drawer=$("#drawer"),shade=$("#shade");

$("#menuOpen")?.addEventListener("click",()=>{
  drawer.classList.add("open");
  shade.classList.add("show");
});

$("#menuClose")?.addEventListener("click",closeDrawer);
shade?.addEventListener("click",closeDrawer);

function closeDrawer(){
  drawer?.classList.remove("open");
  shade?.classList.remove("show");
}

async function refreshAccount(){
  try{
    const r=await fetch("/api/me",{credentials:"include"});
    const d=await r.json();
    const slot=$("#accountSlot");
    const out=$("#logoutBtn");

    if(d.user&&slot){
      slot.textContent="Signed in as "+d.user.email;
      if(out)out.hidden=false;
    }else if(slot){
      slot.innerHTML='<a href="/auth.html">Login / Sign up</a>';
      if(out)out.hidden=true;
    }
  }catch{}
}

$("#logoutBtn")?.addEventListener("click",async()=>{
  await fetch("/api/logout",{method:"POST",credentials:"include"});
  location.href="/";
});

refreshAccount();
