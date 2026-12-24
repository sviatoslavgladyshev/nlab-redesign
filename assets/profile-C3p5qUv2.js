import{W as e,_ as t,a as n,ct as r,g as i,h as a,it as o,o as s,ot as c,v as l,xt as u}from"./index-C-FA1nem.js";import{f as d,h as f,r as p}from"./page-loading-DcS2WMF3.js";async function m(n){let i=p(`#a-body`);i.classList.add(`loaded`,`is-search`);let l=f(),u=n,m=0,h=null,v=(t,n)=>{d({title:u||!t?`Your profile`:n?.display_name||c(t)||`nLab member`,crumb:`Profile`,meta:u||!t?``:e(n?.affiliation||t.email||``)})};function y(e,t,n){v(e,t),u?_(i,e,t,n):g(i,e,t),h=JSON.stringify(t??null)}async function b(){let e=++m,n=o()||(await r(),o());if(e!==m||!l())return;if(!n){v(null,null),i.innerHTML=`<div class="profile-empty"><p>Your drafts, publications and settings are here once you sign in.</p><button class="tbtn primary" type="button" data-acct="in"><span>Sign in</span></button></div>`,s();return}let c=a(n);y(n,c);try{let r=await t(n,{fresh:!0});if(e!==m||!l()||o()?.id!==n.id)return;let a=u&&i.querySelector(`.profile-form`)?.dataset.dirty;JSON.stringify(r??null)!==h&&!a&&y(n,r)}catch{if(e!==m||!l()||o()?.id!==n.id)return;if(c==null){let e=document.createElement(`p`);e.className=`profile-notice`,e.textContent=`Your profile couldn’t be loaded. Showing what we have; try again in a moment.`,e.setAttribute(`role`,`status`),u?y(n,null,e):i.prepend(e)}}}i.addEventListener(`click`,e=>{let t=e.target.closest(`.profile-nav a, [data-tab-link]`);if(!t||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();let n=t.getAttribute(`href`).includes(`settings`);if(n===u)return;u=n,history.pushState({profile:u},``,new URL(u?`profile/settings/`:`profile/`,document.baseURI));let r=o();r?y(r,a(r)):b()}),addEventListener(`account-change`,()=>{l()&&b()}),await b()}var h=e=>`<nav class="profile-nav" aria-label="Profile">
  <a href="profile/"${e?``:` aria-current="page"`}>Overview</a>
  <a href="profile/settings/"${e?` aria-current="page"`:``}>Settings</a>
</nav>`;function g(t,n,r){t.innerHTML=`<div class="profile-layout">
    ${h(!1)}
    ${r?.bio?`<p class="profile-bio">${e(r.bio)}</p>`:``}
    <nav class="profile-links" aria-label="Your work">
      ${[[`Drafts`,`Go on writing`,`write#drafts`],[`Publications`,`Pages you wrote`,`write#publications`],[`Suggestions`,`Edits others propose to your pages`,`suggestions/`]].map(([e,t,n])=>`<a href="${n}"><b>${e}</b><span>${t}</span></a>`).join(``)}
    </nav>
  </div>`,s()}function _(t,r,i,a){t.innerHTML=`<div class="profile-layout profile-settings">
    ${h(!0)}
    <form class="profile-form">
      <section class="profile-panel" aria-labelledby="profile-details">
        <h2 id="profile-details">About you</h2>
        <label>Display name<input name="display_name" required maxlength="80" autocomplete="name"></label>
        <label><span>Affiliation <small>Optional</small></span><input name="affiliation" maxlength="120" autocomplete="organization"></label>
        <label class="profile-wide"><span>Bio <small>Optional</small></span><textarea name="bio" rows="3" maxlength="500"></textarea></label>
      </section>
      <section class="profile-panel" aria-labelledby="profile-preferences">
        <h2 id="profile-preferences">Reading</h2>
        <label>Theme<select name="theme"><option value="system">System setting</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label class="profile-check"><input type="checkbox" name="focus_read"> ADHD reading by default</label>
      </section>
      <div class="profile-save">
        <button class="tbtn primary" type="submit"><span>Save</span></button>
        <p role="status"></p>
      </div>
    </form>
    <section class="profile-panel profile-account">
      <div><h2>Account</h2><p>Signed in as ${e(r.email||c(r))}</p></div>
      <button class="tbtn" type="button" data-acct="out">Sign out</button>
      <button class="tbtn profile-delete" type="button">Delete account</button>
    </section>
    <dialog class="profile-confirm" aria-labelledby="profile-confirm-title" aria-describedby="profile-confirm-description">
      <form>
        <h2 id="profile-confirm-title">Delete your account?</h2>
        <p id="profile-confirm-description">This permanently deletes your account, profile, and synced drafts. Published contributions and browser-only draft copies remain.</p>
        <label>Type <strong>DELETE</strong> to confirm
          <input name="confirmation" autocomplete="off" spellcheck="false" required>
        </label>
        <p role="alert" class="profile-delete-error" hidden></p>
        <div class="profile-confirm-actions">
          <button class="tbtn" type="button" autofocus>Cancel</button>
          <button class="tbtn profile-delete" type="submit" disabled>Delete account</button>
        </div>
      </form>
    </dialog>
  </div>`;let o=p(`.profile-form`,t);a&&o.before(a),o.addEventListener(`input`,()=>{o.dataset.dirty=`1`});let u=o.elements;u.display_name.value=i?.display_name||c(r),u.affiliation.value=i?.affiliation||``,u.bio.value=i?.bio||``,u.theme.value=i?.theme||localStorage.getItem(`nlab-mode`)||`system`,u.focus_read.checked=i?.focus_read??localStorage.getItem(`nlab-focus-read`)===`1`;let d=p(`[role="status"]`,o);o.addEventListener(`submit`,async e=>{e.preventDefault();let t=p(`[type="submit"]`,o);if(t.disabled)return;let i=u.display_name.value.trim();if(!i){d.textContent=`Enter a display name.`,u.display_name.focus();return}let a=n(t);d.textContent=`Saving…`;try{await l(r,{display_name:i,affiliation:u.affiliation.value.trim(),bio:u.bio.value.trim(),theme:u.theme.value,focus_read:u.focus_read.checked}),d.textContent=`Settings saved.`,delete o.dataset.dirty}catch(e){d.textContent=e.message||`Could not save settings.`}finally{a()}}),v(t,r),s()}function v(e,t){let r=p(`.profile-confirm`,e),a=p(`form`,r),o=a.elements.confirmation,s=p(`[role="alert"]`,a),c=p(`[type="button"]`,a),l=p(`[type="submit"]`,a),d=!1;p(`.profile-account .profile-delete`,e).addEventListener(`click`,()=>{a.reset(),s.hidden=!0,l.disabled=!0,r.showModal()}),o.addEventListener(`input`,()=>{l.disabled=o.value!==`DELETE`}),c.addEventListener(`click`,()=>r.close()),r.addEventListener(`cancel`,e=>{d&&e.preventDefault()}),a.addEventListener(`submit`,async e=>{if(e.preventDefault(),d||o.value!==`DELETE`)return;d=!0,o.readOnly=!0,c.disabled=!0,s.hidden=!0;let r=n(l);try{await i(t,o.value),u(`./`,{replace:!0})}catch{s.textContent=`Could not delete your account. Try again in a moment.`,s.hidden=!1,d=!1,o.readOnly=!1,c.disabled=!1,r()}})}export{m as showProfile};