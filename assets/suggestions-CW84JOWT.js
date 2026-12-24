const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/editor-6ccUNT8Z.js","assets/index-CqVQqLh9.js","assets/index-D6cKnxxl.css","assets/article-CkupH3sM.js","assets/rolldown-runtime-DK3Fl9T5.js","assets/tex-BlkS5Kea.js","assets/codemirror-kAb16GXZ.js"])))=>i.map(i=>d[i]);
import{B as e,F as t,G as n,R as r,W as i,at as a,et as o,ot as s,q as c}from"./index-CqVQqLh9.js";import{u as l,y as u}from"./article-CkupH3sM.js";import{n as d}from"./page-loading-qMgQcCXJ.js";function f(){let f=l(`#a-body`);f.classList.add(`loaded`,`is-search`),u({title:`Suggestions`,meta:`Edits others propose to your pages`}),f.innerHTML=`
    <p role="status" id="review-status"></p>
    <div id="review-list"></div>`;let p=l(`#review-status`),m=l(`#review-list`),h=0;async function g(l=``){let u=++h;if(m.replaceChildren(),!i())p.innerHTML=`<button type="button" class="linkish" data-acct="in">Sign in</button> to review suggestions.`;else{p.textContent=l;try{let i=await d(`Loading suggestions…`,a);if(u!==h)return;p.textContent=l||(i.length?``:`No suggestions for your pages yet.`);for(let a of i){let i=a.status===`open`,l={open:`Pending`,accepted:`Accepted`,declined:`Rejected`}[a.status],d=document.createElement(`article`);d.className=`review-card`,d.innerHTML=`
          <div class="review-heading"><a href="${t(e(a.name))}">${t(a.name)}</a><span>${l}</span></div>
          <p>From ${t(a.author_name||`a contributor`)} · ${new Date(a.created_at).toLocaleDateString()}${a.reviewed_at?` · reviewed ${new Date(a.reviewed_at).toLocaleDateString()}`:``}</p>
          ${a.note?`<p>${t(a.note)}</p>`:``}
          <details><summary>View proposed edit</summary>
            <div class="review-sources">
              ${i?`<div><strong>Current source</strong><pre>${t(a.current_source??``)}</pre></div>`:``}
              <div><strong>Proposed source</strong><pre>${t(a.source)}</pre></div>
            </div>
            ${i?`<div class="review-actions">
              <button type="button" class="tbtn primary" data-review="accept" ${a.stale?`disabled`:``}>Accept and publish</button>
              <button type="button" class="tbtn" data-review="reject">Reject</button>
            </div>`:`<button type="button" class="tbtn danger" data-review="delete">Delete suggestion</button>`}
            ${i&&a.stale?`<p>The published page changed after this suggestion. Ask for an updated suggestion before accepting.</p>`:``}
            <p role="status" class="review-feedback"></p>
          </details>`,m.append(d);let f=[...d.querySelectorAll(`[data-review]`)];for(let e of f)e.addEventListener(`click`,async()=>{let t=e.dataset.review===`accept`,i=e.dataset.review===`delete`;if(!i||confirm(`Permanently delete this suggestion from the review history? The published page will stay as it is.`)){for(let e of f)e.disabled=!0;try{let e=``,l=[];if(t){let{pageSummary:t,pageLinks:n}=await s(async()=>{let{pageSummary:e,pageLinks:t}=await import(`./editor-6ccUNT8Z.js`);return{pageSummary:e,pageLinks:t}},__vite__mapDeps([0,1,2,3,4,5,6]));e=t(a.source),l=n(a.source)}i?await n(a.id):await o(a.id,t,a.current_source,e,l),t&&(r(a.name),c(a.name)),u===h&&await g(i?`Suggestion deleted.`:t?`Suggestion accepted and published.`:`Suggestion rejected.`)}catch(e){d.querySelector(`.review-feedback`).textContent=e.message||`Could not review this suggestion.`;for(let e of f)e.disabled=a.stale&&e.dataset.review===`accept`}}})}}catch(e){u===h&&(p.textContent=e.message||`Could not load suggestions.`)}}}addEventListener(`account-change`,()=>g()),g()}export{f as showSuggestions};