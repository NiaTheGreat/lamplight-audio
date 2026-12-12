/**
 * A bookmarklet for the reader's own browser: on an AO3 work, it loads the entire-work page the
 * way that browser (and its AO3 login, if any) sees it, and copies the HTML so it can be pasted
 * into Lamplight. Nothing is sent anywhere; the page text only goes to the clipboard.
 * Written without `%`, quotes-in-quotes or line breaks so it survives being pasted as a bookmark.
 */
export const AO3_BOOKMARKLET =
  "javascript:(async()=>{var m=location.pathname.match(/\\/works\\/(\\d+)/);" +
  "if(!m){alert('Open an AO3 work first, then tap this again.');return}" +
  "var t=await(await fetch('/works/'+m[1]+'?view_full_work=true&view_adult=true',{credentials:'same-origin'})).text();" +
  "try{await navigator.clipboard.writeText(t);alert('Copied. Now paste it into Lamplight.')}" +
  "catch(e){var a=document.createElement('textarea');a.value=t;" +
  "a.style.cssText='position:fixed;top:0;left:0;width:100vw;height:40vh;z-index:99999';" +
  "document.body.appendChild(a);a.focus();a.select();" +
  "alert('Copy the text in the box at the top of the page, then paste it into Lamplight.')}})()";
