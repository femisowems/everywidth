/* Everywidth Unblock — presence handshake for the Everywidth page. */
(function(){
  var VERSION='0.1.0';
  function announce(){
    document.documentElement.dataset.everywidthUnblock=VERSION;
    window.postMessage({type:'everywidth-unblock:ready',version:VERSION},'*'); /* version only, no data */
  }
  window.addEventListener('message',function(e){
    if(e.source===window&&e.data&&e.data.type==='everywidth-unblock:ping')announce();
  });
  announce();
})();
