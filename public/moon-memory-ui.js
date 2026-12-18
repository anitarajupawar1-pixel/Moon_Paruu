(function(){
  var api=window.parent.MoonMemory;
  if(!api)return;
  var $=function(id){return document.getElementById(id)};
  var overlay=document.createElement("div");
  overlay.id="memoriesOverlay";
  overlay.setAttribute("role","dialog");
  overlay.setAttribute("aria-modal","true");
  overlay.setAttribute("aria-label","MOON Memories");
  document.body.appendChild(overlay);
  var style=document.createElement("style");
  style.textContent="#memoriesOverlay{position:fixed;inset:0;z-index:23;display:none;place-items:center;padding:18px;background:rgba(0,4,14,.82);backdrop-filter:blur(12px)}#memoriesOverlay.open{display:grid}.memory-card{max-height:85vh;overflow:auto}.memory-card textarea{box-sizing:border-box;width:100%;min-height:75px;padding:12px;border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.3);color:var(--ivory);font:inherit;resize:vertical}.memory-item{padding:12px;margin-top:10px;border:1px solid var(--line);border-radius:10px;color:var(--ivory);font-size:13px;overflow-wrap:anywhere}.memory-item button{margin:8px 8px 0 0;padding:6px 12px;border:1px solid var(--line);border-radius:20px;background:transparent;color:var(--ivory)}";
  document.head.appendChild(style);
  overlay.innerHTML='<div class="personal-card memory-card"><h2>MOON Memories</h2><p>MOON ki important yaadein yahan save aur manage karo.</p><textarea id="memoryInput" maxlength="500" placeholder="MOON ko kya yaad rakhna chahiye?"></textarea><div class="personal-actions"><button id="saveMemory" type="button">Save</button><button id="clearMemories" type="button">Clear All</button><button id="closeMemories" type="button">Close</button></div><div id="memoryList"></div></div>';
  var input=overlay.querySelector("#memoryInput"),list=overlay.querySelector("#memoryList");
  function render(){list.textContent="";api.readMemories().forEach(function(m){var item=document.createElement("div"),txt=document.createElement("div"),edit=document.createElement("button"),del=document.createElement("button");item.className="memory-item";txt.textContent=m.text;edit.textContent="Edit";del.textContent="Delete";edit.onclick=function(){var v=prompt("Edit memory:",m.text);if(v&&v.trim()){api.updateMemory(m.id,v);render()}};del.onclick=function(){if(confirm("Delete this memory?")){api.deleteMemory(m.id);render()}};item.append(txt,edit,del);list.appendChild(item)});}
  function open(){render();overlay.classList.add("open");}
  function close(){overlay.classList.remove("open");input.value="";}
  overlay.querySelector("#saveMemory").onclick=function(){if(input.value.trim()){api.addMemory(input.value);input.value="";render();}};
  overlay.querySelector("#clearMemories").onclick=function(){if(confirm("Clear all saved memories?")){api.clearMemories();render()}};
  overlay.querySelector("#closeMemories").onclick=close;
  overlay.addEventListener("click",function(e){if(e.target===overlay)close()});
  document.getElementById("sMem").addEventListener("click",open);
  document.addEventListener("keydown",function(e){if(e.key==="Escape")close()});
})();
