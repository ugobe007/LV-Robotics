/* Public event listing: uses the SAME existing public anon configuration as main.js.
 * No auth sessions, writes, function calls or sync from visitors. */
'use strict';
(() => {
  const SUPABASE_URL = 'https://ubanpswucfkdvixityoe.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViYW5wc3d1Y2ZrZHZpeGl0eW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NDk2MjgsImV4cCI6MjA5NjQyNTYyOH0.KogBL-y8tq5VkAucR6WABmr6D3yLXlx1vNvRJu7FpPY';
  async function readEvents(params) {
    const path=new URL('/rest/v1/events',SUPABASE_URL);
    path.search=new URLSearchParams(params).toString();
    const response=await fetch(path,{method:'GET',headers:{apikey:SUPABASE_ANON_KEY,Authorization:'Bearer '+SUPABASE_ANON_KEY},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw new Error('Public events unavailable');
    const rows=await response.json();
    if(!Array.isArray(rows)) throw new Error('Invalid calendar');
    return rows;
  }
  window.LVEventCalendar.refreshRows(async()=>{
    const now=new Date().toISOString();
    const results=await Promise.allSettled([
      readEvents({select:'*',status:'eq.published',start_date:'gte.'+now,order:'start_date.asc',limit:'12'}),
      readEvents({select:'*',status:'in.(published,completed)',start_date:'lt.'+now,order:'start_date.desc',limit:'100'})
    ]);
    const good=results.filter(r=>r.status==='fulfilled');
    return {rows:good.flatMap(r=>r.value),complete:good.length===2};
  });
})();
