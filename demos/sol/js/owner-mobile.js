(function(){
  "use strict";
  const Api = window.DNBAdminApi;
  let state = null;
  let autoRefreshTimer = null;
  let realtimeClient = null;
  let realtimeChannel = null;
  let realtimeRefreshTimer = null;
  let realtimeAuthTimer = null;

  const auth = document.querySelector("#owner-mobile-auth");
  const shell = document.querySelector("#owner-mobile-shell");
  const toast = document.querySelector("#owner-mobile-toast");

  function showToast(message, error=false){
    toast.textContent=message; toast.hidden=false; toast.classList.toggle("error",error);
    clearTimeout(showToast.timer); showToast.timer=setTimeout(()=>{toast.hidden=true;toast.classList.remove("error");},2600);
  }
  function money(value){ return `£${new Intl.NumberFormat("en-GB").format(Math.round(Number(value||0)))}`; }
  function escapeHtml(value){ return String(value??"").replace(/[&<>"']/g,(ch)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[ch]); }
  function clientName(id){ return state.clients.find(x=>x.id===id)?.fullName || "Client"; }
  function serviceName(id){ return state.services.find(x=>x.id===id)?.name || "Treatment"; }
  function employeeName(id){ return state.employees.find(x=>x.id===id)?.displayName || "Staff"; }
  function statusLabel(status){ return ({confirmed:"Booked",completed:"Completed",cancelled:"Cancelled",no_show:"No-show"})[status]||status; }

  function businessDateParts(date=new Date()){
    const tz=state?.business?.timezone||"Europe/London";
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date);
    const map=Object.fromEntries(parts.filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
    return {date:`${map.year}-${map.month}-${map.day}`,time:`${map.hour}:${map.minute}`};
  }
  function dateKeyFromTimestamp(value){ return businessDateParts(new Date(value)).date; }
  function parseDate(value){ const [y,m,d]=value.split("-").map(Number); return new Date(y,m-1,d,12); }
  function dateKey(date){ return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; }
  function startOfWeekKey(today){ const d=parseDate(today); const offset=(d.getDay()+6)%7; d.setDate(d.getDate()-offset); return dateKey(d); }
  function startOfMonthKey(today){ const d=parseDate(today); d.setDate(1); return dateKey(d); }
  function inRange(key,start,end){ return key>=start && key<=end; }

  function financialEntries(){
    const appointmentById=new Map((state.appointments||[]).map(a=>[a.id,a]));
    const appointment=(state.payments||[]).map(p=>{
      const appt=appointmentById.get(p.appointmentId);
      return {
        date:appt?.date || dateKeyFromTimestamp(p.paidAt),
        amount:Number(p.amount||0),
        commission:Number(p.commissionAmount||0),
        kind:"appointment"
      };
    });
    const plans=(state.clientPlanPayments||[]).map(p=>({date:dateKeyFromTimestamp(p.paidAt),amount:Number(p.amount||0),commission:0,kind:"plan"}));
    return [...appointment,...plans];
  }
  function financialRange(start,end){
    const entries=financialEntries().filter(e=>inRange(e.date,start,end));
    return {
      revenue:entries.reduce((s,e)=>s+e.amount,0),
      commission:entries.reduce((s,e)=>s+e.commission,0),
      planSales:entries.filter(e=>e.kind==="plan").reduce((s,e)=>s+e.amount,0)
    };
  }

  function scheduleRealtimeRefresh(){
    clearTimeout(realtimeRefreshTimer);
    realtimeRefreshTimer=setTimeout(()=>{
      if(document.visibilityState==="visible" && state) loadAndShow().catch((error)=>console.warn("Owner mobile realtime refresh failed",error));
    },180);
  }

  async function refreshRealtimeAuth(){
    if(!realtimeClient) return;
    const session=await Api.getSession();
    if(!session?.access_token) return;
    await Promise.resolve(realtimeClient.realtime.setAuth(session.access_token));
  }

  async function cleanupRealtime(){
    clearTimeout(realtimeRefreshTimer);
    clearInterval(realtimeAuthTimer);
    realtimeRefreshTimer=null; realtimeAuthTimer=null;
    if(realtimeClient && realtimeChannel){
      try{ await realtimeClient.removeChannel(realtimeChannel); }catch(_){ }
    }
    try{ realtimeClient?.realtime?.disconnect?.(); }catch(_){ }
    realtimeChannel=null; realtimeClient=null;
  }

  async function setupRealtime(){
    if(realtimeClient || !state?.business?.id) return;
    const config=window.DNB_CONFIG||{};
    if(!window.supabase?.createClient || !config.supabaseUrl || !config.supabasePublishableKey) return;
    try{
      const session=await Api.getSession();
      if(!session?.access_token) return;
      realtimeClient=window.supabase.createClient(
        config.supabaseUrl,
        config.supabasePublishableKey,
        {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
      );
      await Promise.resolve(realtimeClient.realtime.setAuth(session.access_token));
      realtimeChannel=realtimeClient
        .channel(`dnb-owner-mobile-${state.business.id}`)
        .on("postgres_changes",{event:"*",schema:"public",table:"appointments",filter:`business_id=eq.${state.business.id}`},scheduleRealtimeRefresh)
        .on("postgres_changes",{event:"*",schema:"public",table:"waitlist_entries",filter:`business_id=eq.${state.business.id}`},scheduleRealtimeRefresh)
        .subscribe((status)=>{
          if(["CHANNEL_ERROR","TIMED_OUT","CLOSED"].includes(status)) console.warn("Owner mobile realtime channel status",status);
        });
      realtimeAuthTimer=setInterval(()=>refreshRealtimeAuth().catch(()=>{}),10*60*1000);
    }catch(error){ console.warn("Owner mobile realtime setup failed",error); }
  }

  function render(){
    const now=businessDateParts();
    const today=now.date;
    const weekStart=startOfWeekKey(today);
    const monthStart=startOfMonthKey(today);
    const todays=[...(state.appointments||[])].filter(a=>a.date===today).sort((a,b)=>a.startTime.localeCompare(b.startTime));
    const activeTodays=todays.filter(a=>a.status!=="cancelled");
    const upcoming=todays.filter(a=>a.status==="confirmed" && a.startTime>=now.time);
    const completed=todays.filter(a=>a.status==="completed");
    const cancelled=todays.filter(a=>a.status==="cancelled");
    const noShow=todays.filter(a=>a.status==="no_show");
    const todayFinance=financialRange(today,today);
    const weekFinance=financialRange(weekStart,today);
    const monthFinance=financialRange(monthStart,today);
    const activeWait=(state.waitlistEntries||[]).filter(w=>["waiting","notified"].includes(w.status));

    document.querySelector("#owner-mobile-date").textContent=new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long"}).format(parseDate(today));
    document.querySelector("#owner-mobile-updated").textContent=`Updated ${now.time}`;
    document.querySelector("#mobile-revenue-today").textContent=money(todayFinance.revenue);
    document.querySelector("#mobile-completed-today").textContent=`${completed.length} completed`;
    document.querySelector("#mobile-net-today").textContent=`Salon: ${money(todayFinance.revenue-todayFinance.commission)}`;
    document.querySelector("#mobile-appts-today").textContent=String(activeTodays.length);
    document.querySelector("#mobile-upcoming-today").textContent=String(upcoming.length);
    document.querySelector("#mobile-cancelled-today").textContent=String(cancelled.length);
    document.querySelector("#mobile-noshow-today").textContent=String(noShow.length);
    document.querySelector("#mobile-revenue-week").textContent=money(weekFinance.revenue);
    document.querySelector("#mobile-revenue-month").textContent=money(monthFinance.revenue);
    document.querySelector("#mobile-commissions-today").textContent=money(todayFinance.commission);
    document.querySelector("#mobile-plan-sales-today").textContent=money(todayFinance.planSales);
    document.querySelector("#mobile-waitlist").textContent=String(activeWait.filter(x=>x.status==="waiting").length);
    document.querySelector("#mobile-waitlist-notified").textContent=String(activeWait.filter(x=>x.status==="notified").length);

    const schedule=document.querySelector("#mobile-today-list");
    schedule.innerHTML=todays.length ? todays.map(a=>`<div class="owner-appointment-row"><span class="owner-appointment-time">${escapeHtml(a.startTime)}</span><div class="owner-appointment-main"><strong>${escapeHtml(clientName(a.clientId))}</strong><span>${escapeHtml(serviceName(a.serviceId))} · ${escapeHtml(employeeName(a.employeeId))}</span></div><span class="owner-status ${a.status}">${escapeHtml(statusLabel(a.status))}</span></div>`).join("") : `<div class="owner-empty">Today nema appointments.</div>`;

    const activity=document.querySelector("#mobile-employee-activity");
    const activeEmployees=state.employees.filter(e=>e.status==="active");
    activity.innerHTML=activeEmployees.length ? activeEmployees.map(e=>{
      const scheduled=todays.filter(a=>a.employeeId===e.id && a.status==="confirmed").length;
      const done=todays.filter(a=>a.employeeId===e.id && a.status==="completed").length;
      return `<tr><td><strong>${escapeHtml(e.displayName)}</strong></td><td><span class="owner-count-pill scheduled">${scheduled}</span></td><td><span class="owner-count-pill completed">${done}</span></td></tr>`;
    }).join("") : `<tr><td colspan="3"><div class="owner-empty">No active staff members.</div></td></tr>`;
  }

  async function loadAndShow({toastMessage=""}={}){
    state=await Api.loadAdminState();
    if ((state.role||state.context?.membership?.role)!=="owner") {
      await Api.signOut();
      state=null;
      shell.hidden=true; auth.hidden=false;
      document.querySelector("#owner-mobile-message").textContent="The mobile owner dashboard is available to the owner only.";
      return;
    }
    auth.hidden=true; shell.hidden=false;
    render();
    setupRealtime();
    if(toastMessage) showToast(toastMessage);
  }

  document.querySelector("#owner-mobile-login").addEventListener("submit",async(event)=>{
    event.preventDefault();
    const button=event.currentTarget.querySelector('button[type="submit"]');
    button.disabled=true; document.querySelector("#owner-mobile-message").textContent="";
    try{
      await Api.signIn(document.querySelector("#owner-mobile-email").value.trim(),document.querySelector("#owner-mobile-password").value);
      await loadAndShow();
    }catch(error){ document.querySelector("#owner-mobile-message").textContent=error.message; }
    finally{ button.disabled=false; }
  });

  document.querySelector("#owner-mobile-refresh").addEventListener("click",async()=>{
    const button=document.querySelector("#owner-mobile-refresh"); button.disabled=true;
    try{ await loadAndShow({toastMessage:"Data refreshed."}); }
    catch(error){ showToast(error.message,true); }
    finally{ button.disabled=false; }
  });

  document.querySelector("#owner-mobile-logout").addEventListener("click",async()=>{
    clearInterval(autoRefreshTimer); await cleanupRealtime(); await Api.signOut(); state=null; shell.hidden=true; auth.hidden=false;
    document.querySelector("#owner-mobile-message").textContent="You have been signed out.";
  });

  document.querySelectorAll("[data-mobile-scroll]").forEach(button=>button.addEventListener("click",()=>{
    if(button.dataset.mobileScroll==="top") window.scrollTo({top:0,behavior:"smooth"});
    else document.querySelector(".owner-mobile-section")?.scrollIntoView({behavior:"smooth",block:"start"});
  }));

  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible" && state){
      refreshRealtimeAuth().catch(()=>{});
      loadAndShow().catch(()=>{});
    }
  });

  (async()=>{
    try{
      const session=await Api.getSession();
      if(!session){ auth.hidden=false; return; }
      await loadAndShow();
      autoRefreshTimer=setInterval(()=>{ if(document.visibilityState==="visible" && state) loadAndShow().catch(()=>{}); },60000);
    }catch(error){ shell.hidden=true; auth.hidden=false; document.querySelector("#owner-mobile-message").textContent=error.message; }
  })();
})();
