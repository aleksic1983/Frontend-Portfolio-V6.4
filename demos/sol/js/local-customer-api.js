(function(){"use strict";
const S=window.DNBStore, load=()=>S.load();
const time=t=>String(t||'').slice(0,5);
function catalog(){const d=load();return {business:{...d.business,days_available_in_advance:d.business.daysAvailableInAdvance,minimum_booking_notice:d.business.minimumBookingNotice},services:d.services.filter(x=>x.active).map(x=>({...x,duration_minutes:x.duration,display_order:x.order})),employees:d.employees.filter(x=>x.status==='active'&&x.visibleInBooking!==false).map(x=>({...x,display_name:x.displayName,display_order:x.order,photo_url:x.photoUrl||null})),employee_services:d.employees.flatMap(e=>e.services.filter(x=>x.enabled).map(x=>({employee_id:e.id,service_id:x.serviceId,custom_price:x.customPrice,custom_duration_minutes:x.customDuration}))) };}
function slots(serviceId,date,empId){
 const d=load();
 const available=S.availability(d,serviceId,empId||'any',date);
 const availableByTime=new Map(available.map(s=>[s.startTime,s.candidates]));
 const weekday=new Date(`${date}T12:00:00`).getDay();
 const closed=(d.businessClosedDates||[]).includes(date)||(d.business.closedDays||[]).includes(weekday);
 if(closed)return [];
 const employees=S.eligibleEmployees(d,serviceId).filter(e=>!empId||e.id===empId);
 const eligible=employees.map(e=>{
   const hours=(e.workingHours||[]).find(h=>h.dayOfWeek===weekday);
   const away=(e.timeOff||[]).some(period=>date>=period.startDate&&date<=period.endDate);
   return {employee:e,hours,service:S.effectiveService(d,e.id,serviceId),away};
 }).filter(x=>x.hours&&x.hours.isWorking&&!x.away&&x.service);
 if(!eligible.length)return [];
 const minNotice=Number(d.business.minimumBookingNotice||0)*60000;
 const interval=Number(d.business.slotInterval||30);
 const earliest=Math.min(...eligible.map(x=>S.timeToMinutes(x.hours.startTime)));
 const latest=Math.max(...eligible.map(x=>S.timeToMinutes(x.hours.endTime)));
 const result=[];
 for(let minute=earliest;minute<latest;minute+=interval){
   const start=S.minutesToTime(minute);
   if(new Date(`${date}T${start}:00`).getTime()<Date.now()+minNotice)continue;
   const scheduled=eligible.filter(x=>minute>=S.timeToMinutes(x.hours.startTime)&&minute+x.service.duration<=S.timeToMinutes(x.hours.endTime));
   if(!scheduled.length)continue;
   const bookable=availableByTime.get(start)||[];
   // Show a booked time only when every eligible specialist is unavailable.
   const candidates=bookable.length?bookable.map(c=>({employee_id:c.employee.id,effective_price:c.service.price,effective_duration:c.service.duration,is_available:true})):
      [{employee_id:scheduled[0].employee.id,effective_price:scheduled[0].service.price,effective_duration:scheduled[0].service.duration,is_available:false}];
   result.push(...candidates.map(c=>({start_time:start,...c})));
 }
 return result;
}
function ownAppointments(id){const d=load();return d.appointments.filter(a=>a.clientId===id).map(a=>({...a,appointment_id:a.id,date:a.date,start_time:a.startTime,end_time:a.endTime,service_name:S.getService(d,a.serviceId)?.name,employee_name:S.getEmployee(d,a.employeeId)?.displayName}));}
window.DNBSupabase={getBookingCatalog:async()=>catalog(),getBookingSlots:async(s,d,e)=>slots(s,d,e),getAvailableSlots:async(s,d,e)=>slots(s,d,e),
createAppointment:async p=>{const d=load();const v=S.createAppointment(d,{serviceId:p.serviceId,employeeChoice:p.employeeId||'any',date:p.date,startTime:time(p.startTime),client:{fullName:p.fullName,phone:p.phone,email:p.email,marketingOptIn:p.marketingOptIn}});return {appointment_id:v.appointment.id,client_id:v.client.id,customer_token:p.customerToken||'demo',employee_id:v.employee.id,date:v.appointment.date,start_time:v.appointment.startTime,end_time:v.appointment.endTime,price:v.appointment.price,duration_minutes:v.appointment.duration};},
claimDeviceAppointments:async()=>({}),getCustomerPortal:async id=>{const d=load();const c=d.clients.find(x=>x.id===id);return {client:c?{id:c.id,full_name:c.fullName,phone:c.phone,email:c.email}:null,appointments:ownAppointments(id),notifications:[],waitlist:[],plans:[],loyalty:null};},getCustomerLiveState:async id=>({appointments:ownAppointments(id),notifications:[],waitlist:[]}),
cancelAppointment:async(id)=>{const d=load();S.updateAppointmentStatus(d,id,'cancelled');return {success:true};},joinWaitlist:async()=>{throw Error('The waiting list is not available in offline demo mode yet.');},cancelWaitlist:async()=>({success:true}),markCustomerNotificationsRead:async()=>({}),getCustomerPushDiagnostics:async()=>({}),createCustomerPushTest:async()=>({}),registerPushSubscription:async()=>({}),disablePushSubscription:async()=>({})};
})();