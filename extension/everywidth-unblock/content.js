/* Everywidth Unblock — presence handshake for the Everywidth page.
   Runs only on Everywidth pages (see manifest matches). Announces the
   version only; reads no page content. */
(function(){
  var VERSION='0.2.0';
  function announce(){
    document.documentElement.dataset.everywidthUnblock=VERSION;
    window.postMessage({type:'everywidth-unblock:ready',version:VERSION},'*'); /* version only, no data */
  }
  window.addEventListener('message',function(e){
    if(e.source===window&&e.data&&e.data.type==='everywidth-unblock:ping')announce();
  });
  announce();
})();
