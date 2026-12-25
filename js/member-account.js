/* Open signup; verified profile insertion creates membership on the server. */
(function (root) {
  "use strict";
  const PROJECT = "https://ubanpswucfkdvixityoe.supabase.co";
  const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InViYW5wc3d1Y2ZrZHZpeGl0eW9lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA4NDk2MjgsImV4cCI6MjA5NjQyNTYyOH0.KogBL-y8tq5VkAucR6WABmr6D3yLXlx1vNvRJu7FpPY";
  const verified = user => Boolean(user && user.id && user.email && user.email_confirmed_at && !user.is_anonymous);
  async function verifiedUser(client) {
    const identity=await client.auth.getUser();
    if(identity.error || !verified(identity.data?.user)) throw Error("identity_unverified");
    return identity.data.user;
  }
  async function inspectAccount(client) {
    const session=await client.auth.getSession();
    if(session.error)throw Error("session_unavailable");
    if(!session.data?.session)return {state:"signed_out"};
    let user;
    try{user=await verifiedUser(client);}catch{return {state:"unverified"};}
    const admin=await client.from("admin_users").select("role").eq("user_id",user.id).limit(2);
    const isAdmin=!admin.error&&Array.isArray(admin.data)&&admin.data.length===1&&admin.data[0].role==="super_admin";
    const profile=await client.from("members").select("user_id,first_name,last_name,created_at").eq("user_id",user.id).limit(2);
    if(profile.error||!Array.isArray(profile.data)||profile.data.length>1||profile.data.some(r=>r.user_id!==user.id))return {state:"profile_unavailable",email:user.email,isAdmin};
    const approval=await client.from("member_approvals").select("user_id,decision").eq("user_id",user.id).limit(2);
    const ready=!approval.error&&Array.isArray(approval.data)&&approval.data.length<=1&&approval.data.every(r=>r.user_id===user.id&&["approved","declined"].includes(r.decision));
    // Before activation or on a malformed result, fail closed.
    if(!ready || (!profile.data.length && approval.data.length))return {state:"enrollment_unavailable",email:user.email,isAdmin};

    const state=profile.data.length?(approval.data[0]?.decision||"pending"):"profile_missing";
    const row=profile.data[0];
    const ownProfile=row&&typeof row.first_name==="string"&&typeof row.last_name==="string"?{first:row.first_name,last:row.last_name,createdAt:row.created_at}:null;
    return {state,email:user.email,isAdmin,...(ownProfile?{profile:ownProfile}:{})};
  }
  async function newsletterPreference(client) {
    const user=await verifiedUser(client);
    const result=await client.from("newsletter_preferences").select("user_id,subscribed,email_at_consent").eq("user_id",user.id).maybeSingle();
    if(result.error || (result.data && (result.data.user_id!==user.id || typeof result.data.subscribed!=="boolean" || result.data.email_at_consent!==user.email.trim().toLowerCase())))throw Error("newsletter_unavailable");
    return {userId:user.id,exists:!!result.data,subscribed:result.data?.subscribed===true};
  }
  async function saveNewsletter(client,subscribe,expectedUserId) {
    if(typeof subscribe!=="boolean")throw Error("invalid_preference");
    const before=await newsletterPreference(client);
    if(before.userId!==expectedUserId)throw Error("identity_changed");
    if(before.subscribed===subscribe)return before;
    const table=client.from("newsletter_preferences");
    const result=before.exists?await table.update({subscribed:subscribe}).eq("user_id",before.userId):await table.insert({user_id:before.userId,subscribed:subscribe});
    if(result.error)throw Error("newsletter_save_failed");
    const after=await newsletterPreference(client);
    if(after.userId!==expectedUserId||after.subscribed!==subscribe)throw Error("newsletter_not_confirmed");
    return after;
  }
  async function enrollmentReady(client) {
    try { const r=await client.rpc("lv_open_enrollment_ready"); return !r.error&&r.data===true; }
    catch { return false; }
  }
  async function registerAccount(client,email,password) {
    if(!(await enrollmentReady(client)))throw Error("registration_unavailable");
    email=email.trim();
    if(!email||email.length>254||password.length<12||password.length>128)throw Error("invalid_registration");
    const result=await client.auth.signUp({email,password,options:{emailRedirectTo:"https://www.lvrobotics.org/members.html"}});
    if(result.data?.session) {
      await client.auth.signOut({scope:"local"});
      throw Error("confirmation_required");
    }
    if(result.error)throw Error("registration_unconfirmed");
    return true;
  }
  async function submitEnrollment(client,first,last,consent) {
    if(!(await enrollmentReady(client)))throw Error("registration_unavailable");
    const user=await verifiedUser(client);
    first=first.trim();last=last.trim();
    if(!first||!last||first.length>80||last.length>80||consent!==true)throw Error("invalid_application");
    const before=await inspectAccount(client);
    if(before.state!=="profile_missing"||before.email!==user.email)throw Error("application_not_available");
    const result=await client.from("members").insert({user_id:user.id,first_name:first,last_name:last,email:user.email,privacy_consent:true,email_consent:false}).select("user_id").single();
    if(result.error||result.data?.user_id!==user.id)throw Error("application_not_confirmed");
    return inspectAccount(client);
  }
  async function updateOwnProfile(client,first,last) {
    const user=await verifiedUser(client);
    first=first.trim();last=last.trim();
    if(!first||!last||first.length>80||last.length>80)throw Error("invalid_profile");
    const before=await inspectAccount(client);
    if(before.state!=="approved"||before.email!==user.email)throw Error("profile_not_available");
    const result=await client.from("members").update({first_name:first,last_name:last}).eq("user_id",user.id).select("user_id").single();
    if(result.error||result.data?.user_id!==user.id)throw Error("profile_not_confirmed");
    return inspectAccount(client);
  }
  async function requireAdmin(client) {
    const user=await verifiedUser(client);
    const result=await client.from("admin_users").select("role").eq("user_id",user.id).limit(2);
    if(result.error||result.data?.length!==1||result.data[0].role!=="super_admin")throw Error("admin_required");
    return user;
  }
  async function listApplications(client) {
    await requireAdmin(client);
    const result=await client.from("members").select("user_id,first_name,last_name,email,created_at").order("created_at",{ascending:false}).limit(50);
    if(result.error||!Array.isArray(result.data))throw Error("applications_unavailable");
    if(!result.data.length)return [];
    const ids=result.data.map(row=>row.user_id);
    const review=await client.from("member_approvals").select("user_id,decision").in("user_id",ids).limit(50);
    if(review.error||!Array.isArray(review.data)||review.data.some(row=>!ids.includes(row.user_id)||!["approved","declined"].includes(row.decision)))throw Error("reviews_unavailable");
    const decisions=new Map(review.data.map(row=>[row.user_id,row.decision]));
    return result.data.map(row=>({...row,decision:decisions.get(row.user_id)||"pending"}));
  }
  async function listApplicationsPage(client,offset=0) {
    if(!Number.isSafeInteger(offset)||offset<0||offset%50!==0)throw Error("invalid_page");
    await requireAdmin(client);
    const result=await client.from("members").select("user_id,first_name,last_name,email,created_at").order("created_at",{ascending:false}).order("user_id",{ascending:true}).range(offset,offset+50);
    if(result.error||!Array.isArray(result.data)||result.data.length>51||result.data.some(row=>typeof row.user_id!=="string"||!row.user_id)||new Set(result.data.map(row=>row.user_id)).size!==result.data.length)throw Error("applications_unavailable");
    const page=result.data.slice(0,50);
    if(!page.length)return {rows:[],hasNext:false};
    const ids=page.map(row=>row.user_id);
    const review=await client.from("member_approvals").select("user_id,decision,decision_source,reviewed_at").in("user_id",ids).limit(50);
    if(review.error||!Array.isArray(review.data)||review.data.length>ids.length||new Set(review.data.map(row=>row.user_id)).size!==review.data.length||review.data.some(row=>!ids.includes(row.user_id)||!["approved","declined"].includes(row.decision)||!["automatic","administrator"].includes(row.decision_source)))throw Error("reviews_unavailable");
    const decisions=new Map(review.data.map(row=>[row.user_id,row]));
    return {rows:page.map(row=>({...row,decision:decisions.get(row.user_id)?.decision||"pending",source:decisions.get(row.user_id)?.decision_source||null,reviewedAt:decisions.get(row.user_id)?.reviewed_at||null})),hasNext:result.data.length===51};
  }
  async function reviewApplication(client,userId,decision) {
    if(!["approved","declined"].includes(decision)||typeof userId!=="string"||!userId)throw Error("invalid_decision");
    const user=await requireAdmin(client);
    const result=await client.from("member_approvals").upsert({user_id:userId,decision,reviewer_id:user.id,decision_source:"administrator"},{onConflict:"user_id"}).select("user_id,decision").single();
    if(result.error||result.data?.user_id!==userId||result.data?.decision!==decision)throw Error("decision_not_confirmed");
    return result.data;
  }
  async function passwordSignIn(client, email, password) {
    const result=await client.auth.signInWithPassword({email:email.trim(),password});
    if (result.error || !result.data?.session) throw Error("sign_in_failed");
    return inspectAccount(client);
  }
  const RESET_URL="https://www.lvrobotics.org/members.html";
  async function requestPasswordReset(client,email) {
    email=email.trim();
    if(!email||email.length>254)throw Error("invalid_email");
    const session=await client.auth.getSession();
    if(session.error||session.data?.session)throw Error("sign_out_required");
    // Do not disclose whether a supplied address is registered.
    try {await client.auth.resetPasswordForEmail(email,{redirectTo:RESET_URL});}catch {}
  }
  async function completePasswordReset(client,recovery,password,confirmation,stillCurrent=()=>true) {
    if(!recovery?.userId||!recovery?.token||password.length<12||password.length>128||password!==confirmation)throw Error("invalid_recovery");
    const user=await verifiedUser(client);
    const current=await client.auth.getSession();
    if(!stillCurrent()||user.id!==recovery.userId||current.error||current.data?.session?.user?.id!==recovery.userId||current.data?.session?.access_token!==recovery.token)throw Error("identity_changed");
    const result=await client.auth.updateUser({password});
    if(result.error||result.data?.user?.id!==recovery.userId)throw Error("reset_not_confirmed");
  }
  function mount(doc, sdk) {
    const form=doc.getElementById("mc-sign-in");
    if (!form || !sdk || typeof sdk.createClient !== "function") return;
    const status=doc.getElementById("mc-account-status");
    const detail=doc.getElementById("mc-account-detail");
    const logout=doc.getElementById("mc-sign-out");
    const adminLink=doc.getElementById("mc-admin-link");
    const email=doc.getElementById("mc-email");
    const password=doc.getElementById("mc-password");
    const fieldset=form.querySelector("fieldset");
    const signup=doc.getElementById("mc-signup");
    const signupFields=signup.querySelector("fieldset");
    const signupStatus=doc.getElementById("mc-signup-status");
    const enrollment=doc.getElementById("mc-enrollment");
    const enrollFields=enrollment.querySelector("fieldset");
    const reviewPanel=doc.getElementById("mc-review");
    const reviewList=doc.getElementById("mc-review-list");
    const reviewStatus=doc.getElementById("mc-review-status");
    const dashboard=doc.getElementById("mc-dashboard");
    const memberName=doc.getElementById("mc-member-name");
    const memberSince=doc.getElementById("mc-member-since");
    const profileEdit=doc.getElementById("mc-profile-edit");
    const profileFields=profileEdit.querySelector("fieldset");
    const editFirst=doc.getElementById("mc-edit-first"),editLast=doc.getElementById("mc-edit-last");
    const returnParams=new URLSearchParams(root.location.search);
    const hashParams=new URLSearchParams(root.location.hash.slice(1));
    const authReturn=["code","error","error_code"].some(k=>returnParams.has(k)||hashParams.has(k));
    let client;
    try {client=sdk.createClient(PROJECT,ANON,{auth:{flowType:"pkce",detectSessionInUrl:true}});}
    catch {status.textContent="Account service unavailable. Please contact LV Robotics.";return;}
    let revision=0, busy=false, open=false, recovery=null;
    const requestWrap=doc.getElementById("mc-recovery-request-wrap");
    const requestForm=doc.getElementById("mc-recovery-request");
    const requestFields=requestForm.querySelector("fieldset");
    const requestStatus=doc.getElementById("mc-recovery-status");
    const changeForm=doc.getElementById("mc-recovery-change");
    const changeFields=changeForm.querySelector("fieldset");
    const newPassword=doc.getElementById("mc-new-password"),confirmPassword=doc.getElementById("mc-confirm-password");
    const newsletterStatus=doc.getElementById("mc-newsletter-status");
    const newsletterControls=doc.getElementById("mc-newsletter-controls");
    const subscribeButton=doc.getElementById("mc-subscribe"), unsubscribeButton=doc.getElementById("mc-unsubscribe");
    let newsletterUser=null;
    function clearNewsletter(message="Sign in with a verified email to manage your subscription.") {
      newsletterUser=null;newsletterControls.hidden=true;subscribeButton.textContent="Subscribe to weekly emails";subscribeButton.disabled=true;unsubscribeButton.disabled=true;newsletterStatus.textContent=message;
    }
    async function loadNewsletter(id) {
      clearNewsletter("Checking newsletter preference…");
      try {
        const pref=await newsletterPreference(client);
        if(id!==revision||busy)return;
        newsletterUser=pref.userId;newsletterControls.hidden=false;
        subscribeButton.textContent=pref.subscribed?"Subscribed":"Subscribe to weekly emails";subscribeButton.disabled=pref.subscribed;unsubscribeButton.disabled=!pref.subscribed;
        newsletterStatus.textContent=pref.subscribed?"Subscribed on LV Robotics. Delivery is subject to your email provider unsubscribe preferences.":"Not subscribed.";
      } catch {if(id===revision&&!busy)clearNewsletter("Newsletter preferences are not available yet. Please try again later.");}
    }
    for(const [button,choice] of [[subscribeButton,true],[unsubscribeButton,false]])button.addEventListener("click",async()=>{
      if(busy||!newsletterUser||button.disabled)return;
      const owner=newsletterUser;busy=true;const id=++revision;
      clearNewsletter("Saving your preference…");logout.disabled=true;
      let saved=false;
      try {await saveNewsletter(client,choice,owner);saved=true;}catch {}
      busy=false;await refresh();
      if(!saved&&newsletterUser===owner&&id+1===revision)newsletterStatus.textContent="Preference change was not confirmed. Check your subscription before retrying.";
    });
    const render = (result,message) => {
      if(recovery)return;
      adminLink.hidden=!result.isAdmin||busy;
      clearNewsletter();detail.textContent="";dashboard.hidden=true;memberName.textContent="";memberSince.textContent="";profileEdit.reset();profileFields.disabled=true;
      enrollment.hidden=true;enrollFields.disabled=true;reviewPanel.hidden=true;reviewList.replaceChildren();reviewStatus.textContent="";
      const signedOut=result.state==="signed_out";

      const accountVerified =
        !signedOut &&
        result.state !== "unverified" &&
        result.state !== "unavailable" &&
        Boolean(result.email);

      doc.body.classList.toggle(
        "mc-signed-in", accountVerified
      );

      const accountTitle =
        doc.getElementById("account-title");

      if(accountTitle) {
        accountTitle.textContent = accountVerified
          ? "Welcome back."
          : "Your account";
      }

      const accountNav = doc.querySelector(".lv-join");

      if(accountNav) {
        accountNav.textContent = accountVerified
          ? "My Account"
          : "Join";

        accountNav.href = accountVerified
          ? "members.html#account"
          : "membership.html";
      }

      if(accountVerified && result.isAdmin) {
        adminLink.textContent = "Open Command Center →";
      }

      form.hidden=!signedOut;
      requestWrap.hidden=!signedOut;
      requestFields.disabled=!signedOut||busy;
      changeForm.hidden=true;changeFields.disabled=true;changeForm.reset();
      signup.hidden=!signedOut||!open||authReturn;
      signupFields.disabled=!signedOut||!open||busy||authReturn;
      if(!signedOut)signupStatus.textContent="";
      fieldset.disabled=!signedOut||busy;
      logout.hidden=signedOut;
      logout.disabled=busy;
      if(signedOut) {
        status.textContent=message||(authReturn?"If you confirmed your email, sign in to finish your membership. If the link expired, contact LV Robotics.":"Sign in to your LV Robotics website account.");
        return;
      }
      if(result.state==="unverified") {
        status.textContent="We could not verify your account. Sign out and contact LV Robotics.";
        return;
      }
      detail.textContent=result.email||"";
      if(result.email&&!busy)void loadNewsletter(revision);
      status.textContent={
        pending:"Membership activation is not confirmed yet. Contact LV Robotics if this persists.",
        approved:"You are an LV Robotics member. CES letters still require individual review.",
        declined:"Your membership is not active. Contact LV Robotics for assistance.",
        enrollment_unavailable:"Account confirmed. Online enrollment has not been activated or is unavailable. Contact LV Robotics.",
        profile_missing:open?"Account confirmed. No member profile is linked. Complete your membership profile below.":"Account confirmed. Online enrollment is not yet available.",
        profile_unavailable:"Account confirmed, but membership status could not be checked. Please contact LV Robotics.",
        unavailable:"Account service unavailable. Sign out or reload to try again."
      }[result.state]||"Account status unavailable.";
      if(message)status.textContent=message;
      if(result.state==="approved"&&result.profile){
        dashboard.hidden=false;memberName.textContent="Welcome, "+result.profile.first+".";
        const joined=new Date(result.profile.createdAt);
        memberSince.textContent=Number.isFinite(joined.getTime())?"Member since "+joined.toLocaleDateString("en-US",{year:"numeric",month:"long",timeZone:"UTC"}):"Active member";
        editFirst.value=result.profile.first;editLast.value=result.profile.last;profileFields.disabled=busy;
      }
      if(result.state==="profile_missing"&&open){enrollment.hidden=false;enrollFields.disabled=busy;}
      if(result.isAdmin&&!busy&&open){reviewPanel.hidden=false;void loadReviews(revision);}
    };
    function clearPrivate() {
      adminLink.hidden=true;
      clearNewsletter();detail.textContent="";dashboard.hidden=true;memberName.textContent="";memberSince.textContent="";profileEdit.reset();profileFields.disabled=true;enrollment.hidden=true;enrollFields.disabled=true;reviewPanel.hidden=true;reviewList.replaceChildren();
    }
    async function loadReviews(id) {
      reviewStatus.textContent="Loading applications…";
      try {
        const rows=await listApplications(client);
        if(id!==revision||busy||reviewPanel.hidden)return;
        reviewList.replaceChildren();
        reviewStatus.textContent=rows.length?"Showing up to 50 newest member profiles.":"No member profiles yet.";
        for(const row of rows){
          const item=doc.createElement("li"),name=doc.createElement("strong"),info=doc.createElement("p");
          name.textContent=row.first_name+" "+row.last_name;info.textContent=row.email+" · "+row.decision;
          item.append(name,info);
          for(const [decision,label] of [["approved","Activate"],["declined","Deactivate"]]){
            const button=doc.createElement("button");button.type="button";button.className="mc-secondary";button.textContent=label;button.disabled=row.decision===decision;
            button.addEventListener("click",async()=>{
              if(busy||!root.confirm(label+" this membership?"))return;
              busy=true;const current=++revision;reviewList.replaceChildren();reviewStatus.textContent="Saving decision…";logout.disabled=true;
              try{await reviewApplication(client,row.user_id,decision);busy=false;if(current===revision)await refresh();else await refresh();}
              catch{busy=false;await refresh();if(!reviewPanel.hidden)reviewStatus.textContent="Decision was not confirmed. Reload before retrying.";}
            });
            item.append(button);
          }
          reviewList.append(item);
        }
      }catch{if(id===revision&&!reviewPanel.hidden)reviewStatus.textContent="Review queue unavailable.";}
    }
    enrollment.addEventListener("submit",async event=>{
      event.preventDefault();if(busy||enrollment.hidden)return;
      busy=true;enrollFields.disabled=true;logout.disabled=true;const id=++revision;
      status.textContent="Creating membership…";
      try{
        const next=await submitEnrollment(client,doc.getElementById("mc-first-name").value,doc.getElementById("mc-last-name").value,doc.getElementById("mc-enrollment-consent").checked);
        busy=false;enrollment.reset();if(id===revision)render(next);else await refresh();
      }catch{busy=false;await refresh();if(!enrollment.hidden)status.textContent="Membership was not confirmed. Check your status before retrying.";}
    });
    profileEdit.addEventListener("submit",async event=>{
      event.preventDefault();if(busy||dashboard.hidden)return;
      busy=true;profileFields.disabled=true;logout.disabled=true;const id=++revision;
      status.textContent="Saving your profile…";
      try{
        const next=await updateOwnProfile(client,editFirst.value,editLast.value);
        busy=false;if(id===revision)render(next,"Profile updated.");else await refresh();
      }catch{busy=false;await refresh();if(!dashboard.hidden)status.textContent="Profile update was not confirmed. Check your profile before retrying.";}
    });
    async function refresh() {
      if(recovery)return;
      const id=++revision;
      try {const ready=await enrollmentReady(client);const next=await inspectAccount(client);if(id===revision&&!busy){open=ready;render(next);}}
      catch {if(id===revision&&!busy) render({state:"unavailable"});}
    }
    requestForm.addEventListener("submit",async event=>{
      event.preventDefault();
      if(busy||recovery||requestWrap.hidden)return;
      if(root.location.origin!==new URL(RESET_URL).origin){
        requestStatus.textContent="Use the www.lvrobotics.org Member Center to request your reset link.";
        return;
      }
      busy=true;++revision;requestFields.disabled=true;fieldset.disabled=true;signupFields.disabled=true;
      try {
        await requestPasswordReset(client,doc.getElementById("mc-recovery-email").value);
        requestForm.reset();
        requestStatus.textContent="If your account can receive a reset link, check your inbox and spam. Open it in this browser.";
      }catch {requestStatus.textContent="Unable to start recovery. Sign out or reload before trying again.";}
      finally {busy=false;await refresh();}
    });
    changeForm.addEventListener("submit",async event=>{
      event.preventDefault();
      if(busy||!recovery||changeForm.hidden)return;
      const expected=recovery;
      busy=true;changeFields.disabled=true;logout.disabled=true;
      status.textContent="Saving new password…";
      let saved=false;
      try {
        await completePasswordReset(client,expected,newPassword.value,confirmPassword.value,()=>recovery===expected);
        saved=true;
        const result=await client.auth.signOut({scope:"local"});
        if(result.error)throw Error("signout_failed");
        recovery=null;busy=false;render({state:"signed_out"},"Password changed. Sign in using your new password.");
      }catch {
        busy=false;
        if(saved){recovery=null;await refresh();status.textContent="Password changed. Please sign out before signing in again.";}
        else if(recovery===expected){changeFields.disabled=false;logout.disabled=false;status.textContent="Password change not confirmed. Check that both passwords match and have at least 12 characters. If the link expired, sign out and request another.";}
        else await refresh();
      }finally {changeForm.reset();}
    });
    signup.addEventListener("submit",async event=>{
      event.preventDefault();
      if(busy||!open||signup.hidden)return;
      busy=true;signupFields.disabled=true;fieldset.disabled=true;
      signupStatus.textContent="Requesting email verification…";
      try {
        await registerAccount(client,doc.getElementById("mc-signup-email").value,doc.getElementById("mc-signup-password").value);
        signup.reset();
        signupStatus.textContent="If registration can proceed, check your email for a verification link. Then return here to sign in.";
      } catch {
        signupStatus.textContent="Registration could not be confirmed. Try again later or sign in if you already have an account.";
      } finally {
        doc.getElementById("mc-signup-password").value="";
        busy=false;await refresh();
      }
    });
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if(busy||recovery||form.hidden)return;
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
      busy=true;logout.disabled=true;clearPrivate();status.textContent="Signing out…";const id=++revision;
      try {
        const result=await client.auth.signOut({scope:"local"});
        if(result.error)throw Error("signout_failed");
        busy=false;email.value="";password.value="";
        if(id===revision)render({state:"signed_out"}, "Signed out.");else await refresh();
      } catch {busy=false;if(recovery){logout.disabled=false;changeFields.disabled=false;status.textContent="Sign-out could not be confirmed. Try again.";}else render({state:"unavailable"},"Sign-out could not be confirmed. Try again.");}
    });
    client.auth.onAuthStateChange((event,session)=>{
      if(event==="PASSWORD_RECOVERY"&&session?.user?.id&&session?.access_token){
        recovery={userId:session.user.id,token:session.access_token};
        ++revision;clearPrivate();form.hidden=true;fieldset.disabled=true;signup.hidden=true;signupFields.disabled=true;
        requestWrap.hidden=true;requestFields.disabled=true;changeForm.reset();changeForm.hidden=false;changeFields.disabled=busy;
        logout.hidden=false;logout.disabled=busy;status.textContent="Choose a new password for your existing account.";
        return;
      }
      if(event==="SIGNED_OUT") {
        recovery=null;changeForm.reset();changeForm.hidden=true;changeFields.disabled=true;
        ++revision;clearPrivate();enrollment.reset();password.value="";
        if(!busy)render({state:"signed_out"});
      } else if(event==="SIGNED_IN"||event==="USER_UPDATED"||event==="TOKEN_REFRESHED") {
        // Do not call Supabase APIs inside the auth callback.
        if(recovery){
          if(session?.user?.id===recovery.userId&&session?.access_token===recovery.token)return;
          recovery=null;changeForm.reset();changeForm.hidden=true;changeFields.disabled=true;
        }
        if(!busy) {++revision;clearPrivate();root.setTimeout(refresh,0);}
      }
    });
    refresh();
  }
  if(typeof module==="object"&&module.exports)module.exports={inspectAccount,passwordSignIn,submitEnrollment,requireAdmin,listApplications,reviewApplication,enrollmentReady,registerAccount,updateOwnProfile,newsletterPreference,saveNewsletter,listApplicationsPage,requestPasswordReset,completePasswordReset};
  if(root.document)root.LVMemberReview=Object.freeze({listApplicationsPage,reviewApplication});
  if(root.document)root.document.addEventListener("DOMContentLoaded",()=>mount(root.document,root.supabase));
})(typeof window==="undefined"?globalThis:window);




