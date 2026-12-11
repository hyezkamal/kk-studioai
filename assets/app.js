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

async function refreshAccount(){
  try{
    const r = await fetch("/api/me", {
      credentials:"include"
    });

    const d = await r.json();
    const slot = $("#accountSlot");
    const out = $("#logoutBtn");

    if(d.user && slot){
      slot.textContent = "Signed in as " + d.user.email;
      if(out) out.hidden = false;
    }else if(slot){
      slot.innerHTML = '<a href="/auth.html">Login / Sign up</a>';
      if(out) out.hidden = true;
    }
  }catch{}
}

$("#logoutBtn")?.addEventListener("click", async()=>{
  try{
    await fetch("/api/logout", {
      method:"POST",
      credentials:"include"
    });
  }finally{
    location.href="/";
  }
});

refreshAccount();

/* HOME PAGE TOOL SEARCH */

const searchInput = $("#toolSearch");
const clearSearch = $("#clearSearch");
const toolCards = [...document.querySelectorAll(".tool-card")];
const searchCount = $("#searchCount");
const noToolsFound = $("#noToolsFound");

function searchTools(){
  if(!searchInput || !toolCards.length) return;

  const query = searchInput.value
    .toLowerCase()
    .trim();

  let visible = 0;

  toolCards.forEach(card=>{
    const text = (
      card.innerText + " " +
      card.dataset.toolId
    ).toLowerCase();

    const match = text.includes(query);

    card.hidden = !match;

    if(match) visible++;
  });

  if(searchCount){
    searchCount.textContent = query
      ? `${visible} tool${visible === 1 ? "" : "s"} found`
      : `${toolCards.length} tools available`;
  }

  if(noToolsFound){
    noToolsFound.hidden = visible !== 0;
  }

  if(clearSearch){
    clearSearch.hidden = !query;
  }
}

searchInput?.addEventListener("input", searchTools);

clearSearch?.addEventListener("click", ()=>{
  searchInput.value = "";
  searchTools();
  searchInput.focus();
});

searchTools();
