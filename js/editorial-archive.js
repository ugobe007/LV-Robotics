'use strict';
const input=document.getElementById('edition-search'), list=document.getElementById('edition-list');
if(input&&list)input.addEventListener('input',()=>{const q=input.value.trim().toLowerCase();for(const item of list.querySelectorAll('article'))item.hidden=!item.textContent.toLowerCase().includes(q);});
