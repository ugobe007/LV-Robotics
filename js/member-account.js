/* Existing-account access only. No signup, profile mutation or membership approval. */
(function (root) {
  "use strict";
  const PROJECT = "https://ubanpswucfkdvixityoe.supabase.co";
  const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViYW5wc3d1Y2ZrZHZpeGl0eW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NDk2MjgsImV4cCI6MjA5NjQyNTYyOH0.KogBL-y8tq5VkAucR6WABmr6D3yLXlx1vNvRJu7FpPY";
  const verified = user => Boolean(user && user.id && user.email && user.email_confirmed_at && !user.is_anonymous);
  async function inspectAccount(client) {
    const session = await client.auth.getSession();
    if (session.error) throw Error("session_unavailable");
    if (!session.data?.session) return {state:"signed_out"};
    const identity = await client.auth.getUser();
    const user = identity.data?.user;
    if (identity.error || !verified(user)) return {state:"unverified"};
    // RLS is the server boundary. Only request the owner's ID, not other profile fields.
    const profile = await client.from("members").select("user_id").eq("user_id",user.id).limit(2);
    if (profile.error || !Array.isArray(profile.data) || profile.data.length > 1 ||
        profile.data.some(row => row.user_id !== user.id)) return {state:"profile_unavailable",email:user.email};
    return {state:profile.data.length ? "profile_present" : "profile_missing",email:user.email};
  }
  async function passwordSignIn(client, email, password) {
    const result=await client.auth.signInWithPassword({email:email.trim(),password});
    if (result.error || !result.data?.session) throw Error("sign_in_failed");
    return inspectAccount(client);
  }
  function mount(doc, sdk) {
    const form=doc.getElementById("mc-sign-in");
    if (!form || !sdk || typeof sdk.createClient !== "function") return;
    const status=doc.getElementById("mc-account-status");
    const detail=doc.getElementById("mc-account-detail");
    const logout=doc.getElementById("mc-sign-out");
    const email=doc.getElementById("mc-email");
    const password=doc.getElementById("mc-password");
    const fieldset=form.querySelector("fieldset");
    let client;
    try {client=sdk.createClient(PROJECT,ANON,{auth:{detectSessionInUrl:false}});}
    catch {status.textContent="Account service unavailable. Please contact LV Robotics.";return;}
    let revision=0, busy=false;
    const render = (result,message) => {
      detail.textContent="";
      const signedOut=result.state==="signed_out";
      form.hidden=!signedOut;
      fieldset.disabled=!signedOut||busy;
      logout.hidden=signedOut;
      logout.disabled=busy;
      if(signedOut) {
        status.textContent=message||"Sign in with an existing LV Robotics website account.";
        return;
      }
      if(result.state==="unverified") {
        status.textContent="We could not verify your account. Sign out and contact LV Robotics.";
        return;
      }
      detail.textContent=result.email||"";
      status.textContent={
        profile_present:"Account confirmed. A private member profile exists; affiliation requests still require individual review.",
        profile_missing:"Account confirmed. No member profile is linked yet. Contact LV Robotics to request onboarding.",
        profile_unavailable:"Account confirmed, but membership status could not be checked. Please contact LV Robotics.",
        unavailable:"Account service unavailable. Sign out or reload to try again."
      }[result.state]||"Account status unavailable.";
    };
    async function refresh() {
      const id=++revision;
      try {const next=await inspectAccount(client);if(id===revision&&!busy) render(next);}
      catch {if(id===revision&&!busy) render({state:"unavailable"});}
    }
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if(busy)return;
      busy=true;fieldset.disabled=true;status.textContent="Signing in…";detail.textContent="";
      const id=++revision;
      try {
        const next=await passwordSignIn(client,email.value,password.value);
        busy=false;
        if(id===revision)render(next);else await refresh();
      } catch {
        busy=false;
        if(id===revision)render({state:"signed_out"},"Sign-in failed. Check your credentials or contact LV Robotics.");
        else await refresh();
      } finally {password.value="";}
    });
    logout.addEventListener("click",async ()=>{
      if(busy)return;
      busy=true;logout.disabled=true;detail.textContent="";status.textContent="Signing out…";const id=++revision;
      try {
        const result=await client.auth.signOut({scope:"local"});
        if(result.error)throw Error("signout_failed");
        busy=false;email.value="";password.value="";
        if(id===revision)render({state:"signed_out"}, "Signed out.");else await refresh();
      } catch {busy=false;render({state:"unavailable"},"Sign-out could not be confirmed. Try again.");}
    });
    client.auth.onAuthStateChange((event)=>{
      if(event==="SIGNED_OUT") {
        ++revision;detail.textContent="";password.value="";
        if(!busy)render({state:"signed_out"});
      } else if(event==="SIGNED_IN"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED") {
        // Do not call Supabase APIs inside the auth callback.
        if(!busy) root.setTimeout(refresh,0);
      }
    });
    refresh();
  }
  if(typeof module==="object"&&module.exports)module.exports={inspectAccount,passwordSignIn};
  if(root.document)root.document.addEventListener("DOMContentLoaded",()=>mount(root.document,root.supabase));
})(typeof window==="undefined"?globalThis:window);
