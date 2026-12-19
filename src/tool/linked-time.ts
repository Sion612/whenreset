import { parseAnnouncement, type Announcement, type ParseNote } from './announcement';
import { readInstant } from './feed';
import type { LinkedPost } from './x-post';

export function linkedTime(post: LinkedPost): ParseNote {
  if (post.partial) return null;
  const text = post.text.normalize('NFKC').replace(/https?:\/\/\S+/gi,' ').trim();
  const absolute = [...text.matchAll(/\b(\d{4}-\d\d-\d\d)T(\d\d:\d\d(?::\d\d(?:\.\d{1,9})?)?)(Z|[+-]\d\d:\d\d)\b/gi)];
  if (absolute.length > 1) return {error:'severalTimes'};
  const iso = absolute[0];
  if (iso && !/(?:\b(?:published|posted|announced)(?:\s+at)?|发布于|发布时间)\s*:?\s*$/i.test(text.slice(0,iso.index))) {
    if (!readInstant(iso[0])) return {error:'badClock'};
    if (/\b(?:around|approximately|after|about|between|not before)\s*$/i.test(text.slice(0,iso.index))) return {error:'uncertainBound'};
    if (parseAnnouncement(text.replace(iso[0],''),'post')) return {error:'severalTimes'};
    const zone = iso[3]!.toUpperCase()==='Z' ? 'UTC' : iso[3]!;
    return {day:'calendar',date:iso[1]!,time:iso[2]!,zone,zoneHint:zone,published:post.published,
      deadline:/\b(?:by|before|no later than)\s*$/i.test(text.slice(0,iso.index))};
  }
  // A post may repeat "today" in its introduction and its one time clause.
  // Only identical day references can be collapsed. Keep competing clocks.
  const seen = new Set<string>();
  const uniqueDays = text.replace(/\b(?:today|tomorrow|yesterday)\b/gi,day=>{
    const key=day.toLowerCase();
    if (seen.has(key)) return '';
    seen.add(key);
    return day;
  });
  const parsed = parseAnnouncement(uniqueDays,'post');
  if (!parsed || 'error' in parsed) return parsed;
  if (parsed.published && Math.floor(parsed.published.epochMilliseconds/60_000) !==
    Math.floor(post.published.epochMilliseconds/60_000)) return {error:'badPublication'};
  // An eligibility cutoff can appear in a post that also announces a reset.
  // Keep its meaning separate from the time the service will be reset.
  const eligibility = parsed.deadline &&
    /\b(?:sign up|subscribe|create (?:an?|the|your) account|upgrade)\b[^.!?\n]{0,60}\b(?:before|by|no later than)\s+\d/i.test(text);
  return {...parsed, ...(eligibility ? {event:'eligibility' as const} : {}), published:post.published};
}

// A clock without a calendar day is a trial, even for a verified post.
// Never replace an unparsed calendar expression with the publication day.
export function canTryPostDay(post: LinkedPost, note: Announcement) {
  return note.day === 'calendar' && !note.date && !post.partial &&
    !/\b(?:tonight|yesterday|tomorrow|next|last|weekend|week|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b|\d{1,4}\s*[-/.月]\s*\d{1,2}|[上下本]周|星期|后天|前天/i.test(post.text.replace(/https?:\/\/\S+/gi,''));
}
