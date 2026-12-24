import{F as e,J as t,K as n,W as r,c as i,i as a,l as o,r as s,s as c,st as l,u}from"./index-CqVQqLh9.js";import{S as d,u as f,y as p}from"./article-CkupH3sM.js";async function m(i){let s=f(`#a-body`);s.classList.add(`loaded`,`is-search`);let l=d(),u=i,m=0,h=null,v=(t,r)=>{p({title:u||!t?`Your profile`:r?.display_name||n(t)||`nLab member`,crumb:`Profile`,meta:u||!t?``:e(r?.affiliation||t.email||``)})};function y(e,t,n){v(e,t),u?_(s,e,t,n):g(s,e,t),h=JSON.stringify(t??null)}async function b(){let e=++m,n=r()||(await t(),r());if(e!==m||!l())return;if(!n){v(null,null),s.innerHTML=`<div class="profile-empty"><p>Your drafts, publications and settings are here once you sign in.</p><button class="tbtn primary" type="button" data-acct="in"><span>Sign in</span></button></div>`,a();return}let i=c(n);y(n,i);try{let t=await o(n,{fresh:!0});if(e!==m||!l()||r()?.id!==n.id)return;let i=u&&s.querySelector(`.profile-form`)?.dataset.dirty;JSON.stringify(t??null)!==h&&!i&&y(n,t)}catch{if(e!==m||!l()||r()?.id!==n.id)return;if(i==null){let e=document.createElement(`p`);e.className=`profile-notice`,e.textContent=`Your profile couldn’t be loaded. Showing what we have; try again in a moment.`,e.setAttribute(`role`,`status`),u?y(n,null,e):s.prepend(e)}}}s.addEventListener(`click`,e=>{let t=e.target.closest(`.profile-nav a, [data-tab-link]`);if(!t||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();let n=t.getAttribute(`href`).includes(`settings`);if(n===u)return;u=n,history.pushState({profile:u},``,new URL(u?`profile/settings/`:`profile/`,document.baseURI));let i=r();i?y(i,c(i)):b()}),addEventListener(`account-change`,()=>{l()&&b()}),await b()}var h=e=>`<nav class="profile-nav" aria-label="Profile">
  <a href="profile/"${e?``:` aria-current="page"`}>Overview</a>
  <a href="profile/settings/"${e?` aria-current="page"`:``}>Settings</a>
</nav>`;function g(t,n,r){t.innerHTML=`<div class="profile-layout">
    ${h(!1)}
    ${r?.bio?`<p class="profile-bio">${e(r.bio)}</p>`:``}
    <nav class="profile-links" aria-label="Your work">
      ${[[`Drafts`,`Go on writing`,`write#drafts`],[`Publications`,`Pages you wrote`,`write#publications`],[`Suggestions`,`Edits others propose to your pages`,`suggestions/`]].map(([e,t,n])=>`<a href="${n}"><b>${e}</b><span>${t}</span></a>`).join(``)}
    </nav>
  </div>`,a()}function _(t,r,i,o){t.innerHTML=`<div class="profile-layout profile-settings">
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
      <div><h2>Account</h2><p>Signed in as ${e(r.email||n(r))}</p></div>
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
  </div>`;let c=f(`.profile-form`,t);o&&c.before(o),c.addEventListener(`input`,()=>{c.dataset.dirty=`1`});let l=c.elements;l.display_name.value=i?.display_name||n(r),l.affiliation.value=i?.affiliation||``,l.bio.value=i?.bio||``,l.theme.value=i?.theme||localStorage.getItem(`nlab-mode`)||`system`,l.focus_read.checked=i?.focus_read??localStorage.getItem(`nlab-focus-read`)===`1`;let d=f(`[role="status"]`,c);c.addEventListener(`submit`,async e=>{e.preventDefault();let t=f(`[type="submit"]`,c);if(t.disabled)return;let n=l.display_name.value.trim();if(!n){d.textContent=`Enter a display name.`,l.display_name.focus();return}let i=s(t);d.textContent=`Saving…`;try{await u(r,{display_name:n,affiliation:l.affiliation.value.trim(),bio:l.bio.value.trim(),theme:l.theme.value,focus_read:l.focus_read.checked}),d.textContent=`Settings saved.`,delete c.dataset.dirty}catch(e){d.textContent=e.message||`Could not save settings.`}finally{i()}}),v(t,r),a()}function v(e,t){let n=f(`.profile-confirm`,e),r=f(`form`,n),a=r.elements.confirmation,o=f(`[role="alert"]`,r),c=f(`[type="button"]`,r),u=f(`[type="submit"]`,r),d=!1;f(`.profile-account .profile-delete`,e).addEventListener(`click`,()=>{r.reset(),o.hidden=!0,u.disabled=!0,n.showModal()}),a.addEventListener(`input`,()=>{u.disabled=a.value!==`DELETE`}),c.addEventListener(`click`,()=>n.close()),n.addEventListener(`cancel`,e=>{d&&e.preventDefault()}),r.addEventListener(`submit`,async e=>{if(e.preventDefault(),d||a.value!==`DELETE`)return;d=!0,a.readOnly=!0,c.disabled=!0,o.hidden=!0;let n=s(u);try{await i(t,a.value),l(`./`,{replace:!0})}catch{o.textContent=`Could not delete your account. Try again in a moment.`,o.hidden=!1,d=!1,a.readOnly=!1,c.disabled=!1,n()}})}export{m as showProfile};