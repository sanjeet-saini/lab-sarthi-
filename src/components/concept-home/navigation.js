export function mountNavigation(){
    const lifecycle = new AbortController();
    const listen = (target, type, handler) => target.addEventListener(type, handler, {signal: lifecycle.signal});
    const byId = (id) => document.getElementById(id);
    const navigation = byId("navigation");
    const menuSwitch = byId("menu-switch");
    const menus = Array.from(navigation.querySelectorAll("details"));
    for (const menu of menus) {
      let hovered=false, closeTimer;
      lifecycle.signal.addEventListener("abort",()=>clearTimeout(closeTimer));
      listen(menu,"pointerenter",event=>{
        clearTimeout(closeTimer);
        if(event.pointerType!=="mouse" || !matchMedia("(min-width:1041px) and (hover:hover)").matches)return;
        if(!menu.open){menu.open=true;hovered=true;}
      });
      listen(menu,"pointerleave",()=>{closeTimer=setTimeout(()=>{if(hovered && !menu.contains(document.activeElement))menu.open=false;hovered=false;},140);});
      listen(menu.querySelector("summary"),"click",event=>{if(hovered && menu.open){event.preventDefault();hovered=false;}});
      listen(menu,"focusout",event=>{if(event.relatedTarget && !menu.contains(event.relatedTarget))menu.open=false;});
    }
    function setMenu(open) {
      navigation.classList.toggle("open", open);
      menuSwitch.setAttribute("aria-expanded", String(open));
      menuSwitch.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      if (open) navigation.querySelector("a, summary").focus();
      else menus.forEach(menu=>menu.open=false);
    }
    listen(menuSwitch, "click", () => setMenu(!navigation.classList.contains("open")));
    listen(document, "click", (event) => {
      if (event.target.closest("a") || !event.target.closest(".mast")) setMenu(false);
      else menus.forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});
    });
    listen(document, "keydown", (event) => {
      if (event.key !== "Escape" || byId("article-reader")?.open) return;
      const platformMenu=menus.find(menu=>menu.open);
      if (platformMenu) {
        platformMenu.open = false;
        platformMenu.querySelector("summary").focus();
      } else if (navigation.classList.contains("open")) {
        setMenu(false);
        menuSwitch.focus();
      }
    });
    listen(window.matchMedia("(max-width: 1040px)"), "change", () => setMenu(false));

    const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){
      observer.unobserve(entry.target);
      if(!matchMedia("(prefers-reduced-motion:reduce)").matches)entry.target.animate([{opacity:.7,transform:"translateY(8px)"},{opacity:1,transform:"none"}],{duration:220,easing:"ease-out"});
    }});
    document.querySelectorAll(".about-proof img,.feature-spread aside").forEach(el=>observer.observe(el));
    return ()=>{observer.disconnect();lifecycle.abort()};
}
