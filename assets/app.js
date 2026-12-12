const $ = s => document.querySelector(s);

const drawer = $("#drawer");
const shade = $("#shade");

$("#menuOpen")?.addEventListener("click", () => {
  drawer?.classList.add("open");
  shade?.classList.add("show");
});

$("#menuClose")?.addEventListener("click", closeDrawer);
shade?.addEventListener("click", closeDrawer);

function closeDrawer(){
  drawer?.classList.remove("open");
  shade?.classList.remove("show");
}

/* PREMIUM ACCOUNT CARD IN MENU */

function addAccountStyles(){
  if(document.querySelector("#kk-account-menu-style")) return;

  const style=document.createElement("style");
  style.id="kk-account-menu-style";
  style.textContent=`
    #accountSlot{display:block!important;margin:0 0 18px!important}
    .kk-menu-account{
      display:flex;align-items:center;gap:13px;
      padding:16px;border-radius:17px;
      background:linear-gradient(135deg,rgba(135,70,220,.20),rgba(80,45,125,.12));
      border:1px solid rgba(190,145,255,.24);
      min-width:0;
    }
    .kk-menu-avatar{
      width:48px;height:48px;flex-shrink:0;
      display:grid;place-items:center;border-radius:15px;
      color:#fff;font-size:20px;font-weight:900;
      background:linear-gradient(135deg,#7438d6,#b15cff);
      box-shadow:0 5px 18px rgba(155,75,255,.25);
    }
    .kk-menu-account-info{min-width:0;flex:1}
    .kk-menu-account-title{
      color:#fff;font-size:15px;font-weight:800;
      margin-bottom:5px;
    }
    .kk-menu-account-email{
      color:#c9b8df;font-size:13px;line-height:1.5;
      overflow-wrap:anywhere;word-break:break-word;
    }
    .kk-menu-account-status{
      display:inline-block;margin-top:7px;
      color:#d5b5ff;font-size:11px;font-weight:700;
      letter-spacing:.3px;
    }
    .kk-menu-guest{
      display:block;padding:15px;border-radius:15px;
      background:rgba(145,90,220,.12);
      border:1px solid rgba(190,145,255,.2);
      color:#d9c8f0;text-decoration:none;
    }
  `;
  document.head.appendChild(style);
}

async function refreshAccount(){
  const slot=$("#accountSlot");
  const out=$("#logoutBtn");

  try{
    const r=await fetch("/api/me",{credentials:"include"});
    if(!r.ok) throw new Error("Account request failed");

    const d=await r.json();

    if(d.user){
      const email=d.user.email || "Email unavailable";

      if(slot){
        addAccountStyles();
        slot.replaceChildren();

        const card=document.createElement("div");
        card.className="kk-menu-account";

        const avatar=document.createElement("div");
        avatar.className="kk-menu-avatar";
        avatar.textContent=email.charAt(0).toUpperCase();

        const info=document.createElement("div");
        info.className="kk-menu-account-info";

        const title=document.createElement("div");
        title.className="kk-menu-account-title";
        title.textContent="KK Studio Member";

        const emailText=document.createElement("div");
        emailText.className="kk-menu-account-email";
        emailText.textContent=email;

        const status=document.createElement("div");
        status.className="kk-menu-account-status";
        status.textContent="● ACTIVE ACCOUNT";

        info.append(title,emailText,status);
        card.append(avatar,info);
        slot.appendChild(card);
      }

      if(out) out.hidden=false;

    }else{
      if(slot){
        slot.replaceChildren();

        const link=document.createElement("a");
        link.href="/auth.html";
        link.className="kk-menu-guest";
        link.textContent="Guest account · Login / Sign up";
        slot.appendChild(link);
      }

      if(out) out.hidden=true;
    }

    /* Update account details on Settings page */
    document.dispatchEvent(new CustomEvent("kk-account-loaded",{
      detail:{user:d.user || null}
    }));

  }catch(error){
    if(slot){
      slot.textContent="Account information unavailable.";
    }
    if(out) out.hidden=true;

    document.dispatchEvent(new CustomEvent("kk-account-loaded",{
      detail:{user:null,error:true}
    }));
  }
}

$("#logoutBtn")?.addEventListener("click",async()=>{
  const button=$("#logoutBtn");
  if(button) button.disabled=true;

  try{
    await fetch("/api/logout",{
      method:"POST",
      credentials:"include"
    });
  }finally{
    location.href="/";
  }
});

refreshAccount();

/* HOME PAGE TOOL SEARCH */

const searchInput=$("#toolSearch");
const clearSearch=$("#clearSearch");
const toolCards=[...document.querySelectorAll(".tool-card")];
const searchCount=$("#searchCount");
const noToolsFound=$("#noToolsFound");

function searchTools(){
  if(!searchInput || !toolCards.length) return;

  const query=searchInput.value.toLowerCase().trim();
  let visible=0;

  toolCards.forEach(card=>{
    const text=(
      card.innerText+" "+
      (card.dataset.toolId || "")
    ).toLowerCase();

    const match=text.includes(query);
    card.hidden=!match;
    if(match) visible++;
  });

  if(searchCount){
    searchCount.textContent=query
      ? `${visible} tool${visible===1?"":"s"} found`
      : `${toolCards.length} tools available`;
  }

  if(noToolsFound){
    noToolsFound.hidden=visible!==0;
  }

  if(clearSearch){
    clearSearch.hidden=!query;
  }
}

searchInput?.addEventListener("input",searchTools);

clearSearch?.addEventListener("click",()=>{
  searchInput.value="";
  searchTools();
  searchInput.focus();
});

searchTools();

