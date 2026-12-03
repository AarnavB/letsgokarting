(() => {
"use strict";
const frame=document.getElementById("frame"),crumb=document.getElementById("crumb"),title=document.getElementById("page-title");
const views=["screens","components","foundations","responsive"];
const names={home:"Main menu",karts:"Kart selection",tracks:"Track selection",garage:"Kart garage",driving:"Driving environment",pause:"Pause menu",settings:"Settings",results:"Race results",telemetry:"Telemetry dashboard"};
const kart={
rental:{name:"Rental 4-stroke",type:"SINGLE-SPEED",trans:"Centrifugal",img:"assets/kart-rental.svg",detail:"Gear selector hidden for this preset.",speed:78,rpm:4800,max:6000,temps:[74,76,81,79],time:"00:48.321",throttle:68,gear:null,count:null},
sprint:{name:"2-stroke sprint kart",type:"SINGLE-SPEED",trans:"Centrifugal",img:"assets/kart-sprint.svg",detail:"Single-speed transmission · gear selector hidden.",speed:91,rpm:11200,max:14500,temps:[76,78,83,82],time:"00:46.705",throttle:82,gear:null,count:null},
shifter:{name:"125cc shifter kart",type:"SEQUENTIAL",trans:"Manual clutch",img:"assets/kart-shifter.svg",detail:"Six configured forward ratios · sequential gear display.",speed:96,rpm:12800,max:15000,temps:[78,80,84,83],time:"00:45.918",throttle:82,gear:4,count:6}
};
const tracks={
club:{name:"Club Circuit",label:"CLUB",map:"assets/track-club.svg"},
grand:{name:"Grand Circuit",label:"GRAND",map:"assets/track-grand.svg"},
technical:{name:"Technical Circuit",label:"TECH",map:"assets/track-technical.svg"}
};
let activeView="screens",activeScreen="home",selectedKart="rental",selectedTrack="club";
function view(name){
 if(!views.includes(name))return;activeView=name;
 views.forEach(v=>{const el=document.getElementById("view-"+v);if(el)el.hidden=v!==name});
 document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
 title.textContent=name==="screens"?names[activeScreen]:({components:"Component library",foundations:"Design foundations",responsive:"Responsive layouts"}[name]);
 crumb.textContent=title.textContent;
}
function screen(name){
 if(!names[name])return;activeScreen=name;view("screens");
 document.querySelectorAll(".screen").forEach(el=>{const yes=el.id==="screen-"+name;el.hidden=!yes;el.classList.toggle("active",yes)});
 document.querySelectorAll("[data-screen]").forEach(b=>b.classList.toggle("active",b.dataset.screen===name));
 title.textContent=crumb.textContent=names[name];
 if(name==="pause")document.getElementById("pause-context").textContent=tracks[selectedTrack].name+" · "+kart[selectedKart].name;
 if(name==="results")document.getElementById("result-context").textContent=tracks[selectedTrack].name+" · "+kart[selectedKart].name;
}
function selectKart(id){
 if(!kart[id])return;selectedKart=id;
 document.querySelectorAll("[data-kart]").forEach(b=>{const yes=b.dataset.kart===id;b.classList.toggle("selected",yes);b.setAttribute("aria-pressed",String(yes));b.querySelector(".selection").textContent=yes?"✓ SELECTED":"SELECT"});
 const d=kart[id];
 document.getElementById("kart-summary").innerHTML=d.name+' <span class="pill lime-pill">'+d.type+"</span>";
 document.getElementById("kart-detail").textContent=d.detail;
 document.getElementById("home-kart").textContent=d.name;
 document.getElementById("garage-name").textContent=d.name;
 document.getElementById("garage-type").textContent=d.type;
 document.getElementById("garage-transmission").textContent=d.trans;
 document.getElementById("garage-image").src=d.img;
 document.getElementById("garage-image").alt="Illustration of "+d.name;
 updateHud(id);
}
function selectTrack(id){
 if(!tracks[id])return;selectedTrack=id;
 document.querySelectorAll("[data-track]").forEach(b=>{const yes=b.dataset.track===id;b.classList.toggle("selected",yes);b.setAttribute("aria-pressed",String(yes));b.querySelector("footer b").textContent=yes?"✓ SELECTED":"SELECT TRACK"});
 const t=tracks[id];document.getElementById("track-summary").textContent=t.name;document.getElementById("home-track").textContent=t.name;
 document.getElementById("hud-track-label").textContent=t.label;document.getElementById("hud-map").src=t.map;document.getElementById("hud-map").alt=t.name+" schematic minimap";
}
function updateHud(id){
 const d=kart[id],seq=Boolean(d.gear);
 document.getElementById("gear").hidden=!seq;
 document.getElementById("speed").textContent=d.speed;
 document.getElementById("rpm-value").innerHTML=d.rpm.toLocaleString("en-US")+' <i>/ '+d.max.toLocaleString("en-US")+"</i>";
 document.getElementById("rpm-fill").style.width=(100*d.rpm/d.max).toFixed(1)+"%";
 document.getElementById("redline").textContent=d.max.toLocaleString("en-US")+" RPM CONFIGURED LIMIT";
 document.querySelector("#gear strong").textContent=d.gear||"";
 document.querySelector("#gear i").textContent=d.count?"/ "+d.count:"";
 document.getElementById("lap-current").textContent=d.time;
 ["temp-fl","temp-fr","temp-rl","temp-rr"].forEach((id,i)=>document.getElementById(id).textContent=d.temps[i]+"°");
 document.getElementById("throttle").textContent=d.throttle+"%";
 document.getElementById("throttle-bar").style.width=d.throttle+"%";
 document.getElementById("cockpit-kart").textContent=d.name.toUpperCase();
 document.getElementById("pause-context").textContent=tracks[selectedTrack].name+" · "+d.name;
 document.getElementById("result-context").textContent=tracks[selectedTrack].name+" · "+d.name;
 document.querySelectorAll("[data-mode]").forEach(b=>{const on=(seq&&b.dataset.mode==="shifter")||(!seq&&b.dataset.mode==="rental");b.classList.toggle("active",on);b.setAttribute("aria-pressed",String(on))});
}
function selectMode(mode){selectKart(mode==="shifter"?"shifter":(selectedKart==="sprint"?"sprint":"rental"))}
function closeModals(){document.querySelectorAll(".modal-shade").forEach(m=>m.hidden=true)}
document.addEventListener("click",e=>{
 const v=e.target.closest("[data-view]");if(v){e.preventDefault();view(v.dataset.view);if(v.dataset.screen)screen(v.dataset.screen);return}
 const s=e.target.closest("[data-screen]");if(s){e.preventDefault();screen(s.dataset.screen);return}
 const size=e.target.closest("[data-size]");if(size){frame.dataset.size=size.dataset.size;document.querySelectorAll(".size").forEach(b=>b.classList.toggle("active",b===size));return}
 const k=e.target.closest("[data-kart]");if(k){selectKart(k.dataset.kart);return}
 const t=e.target.closest("[data-track]");if(t){selectTrack(t.dataset.track);return}
 const mode=e.target.closest("[data-mode]");if(mode){selectMode(mode.dataset.mode);return}
 const go=e.target.closest("[data-go]");
 if(go){const next=go.dataset.go;closeModals();screen(next);return}
 const open=e.target.closest("[data-modal]");if(open){const modal=document.getElementById(open.dataset.modal);if(modal){modal.hidden=false;modal.querySelector("button")?.focus()}return}
 const close=e.target.closest("[data-close]");if(close){closeModals();return}
 if(e.target.classList.contains("modal-shade")){closeModals();return}
 const toggle=e.target.closest(".toggle");if(toggle){const on=toggle.getAttribute("aria-checked")!=="true";toggle.classList.toggle("on",on);toggle.setAttribute("aria-checked",String(on));return}
 const seg=e.target.closest(".segmented button");if(seg&&!seg.disabled){seg.parentElement.querySelectorAll("button").forEach(b=>{b.classList.toggle("active",b===seg);b.setAttribute("aria-pressed",String(b===seg))});return}
 const settings=e.target.closest(".settings-nav button");if(settings){settings.parentElement.querySelectorAll("button").forEach(b=>b.classList.toggle("active",b===settings));return}
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModals()});
function range(inputId,outId){
 const input=document.getElementById(inputId),output=document.getElementById(outId);if(!input||!output)return;
 const update=()=>{const min=Number(input.min||0),max=Number(input.max||100),value=Number(input.value),pct=(value-min)/(max-min)*100;input.style.background="linear-gradient(90deg,var(--lime) 0 "+pct+"%,#2c3943 "+pct+"% 100%)";output.textContent=value+"%"};input.addEventListener("input",update);update();
}
range("steer","steer-out");range("ui-scale","scale-out");range("demo-range","demo-range-out");
document.getElementById("reset").addEventListener("click",()=>{
 const input=document.getElementById("steer");input.value=72;input.dispatchEvent(new Event("input"));
 document.querySelectorAll(".setup .toggle").forEach((el,i)=>{el.classList.toggle("on",i===0);el.setAttribute("aria-checked",String(i===0))});
});
screen("home");selectTrack("club");selectKart("rental");
})();