"use strict";
(function(){
  const count=document.getElementById("home-directory-count");
  if(!count || typeof MASTER_HUMANOID_CATALOG==="undefined" || !Array.isArray(MASTER_HUMANOID_CATALOG))return;
  const catalog=MASTER_HUMANOID_CATALOG;
  count.textContent=" · "+catalog.length+" models";
})();
