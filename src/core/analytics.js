// Only send coarse page groups and explicit interaction metadata.
const sections = new Set(['wiki', 'search', 'library', 'forum', 'cqts', 'recent', 'all', 'write', 'profile', 'suggestions']);
function pageGroup() {
  const path = location.pathname.slice(new URL(document.baseURI).pathname.length);
  const group = path.split('/')[0];
  if (!group || group === 'index.html') return 'home';
  return sections.has(group) ? group : 'other';
}

const token = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN?.trim();
const allowed = new Set([
  'token', 'distinct_id', '$device_id', '$session_id', '$window_id', '$lib', '$lib_version',
  '$process_person_profile', '$ip', '$browser', '$device_type', '$current_url', '$pathname',
  'page_group', 'result_count', 'placement',
]);
const client = token && navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl
  ? import('posthog-js/dist/module.slim.no-external.js').then(({ default: posthog }) => {
      posthog.init(token, {
        api_host: import.meta.env.VITE_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
        autocapture: false, capture_pageview: false, capture_pageleave: false,
        disable_session_recording: true, disable_surveys: true, advanced_disable_flags: true,
        person_profiles: 'never', ip: false, save_referrer: false, save_campaign_params: false,
        before_send(event) {
          if (!event?.properties?.page_group) return null;
          const props = event.properties;
          for (const key of Object.keys(props)) if (!allowed.has(key)) delete props[key];
          props.$pathname = '/' + props.page_group;
          props.$current_url = location.origin + props.$pathname;
          return event;
        },
      });
      return posthog;
    }).catch(() => null)
  : null;

export function track(event, properties = {}) {
  const page_group = pageGroup();
  client?.then((sdk) => sdk?.capture(event, { ...properties, page_group })).catch(() => {});
}
