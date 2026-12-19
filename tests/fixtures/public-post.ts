// Synthetic post numbers and responses. Tests block external networking.
export function postStub(time='2026-12-19T05:41:43.000Z', sequence=1) {
  const timestamp = Date.parse(time);
  const id = String((BigInt(timestamp) - 1288834974657n) << 22n | BigInt(sequence));
  const url = 'https://x.com/thsottiaux/status/' + id;
  const x = 'https://publish.x.com/oembed?url=' + encodeURIComponent(url) + '&omit_script=1&dnt=true&hide_thread=true';
  const fx = 'https://api.fxtwitter.com/2/status/' + id;
  const day = new Intl.DateTimeFormat('en-US',{timeZone:'UTC',year:'numeric',month:'long',day:'numeric'}).format(timestamp);
  const instant = new Date(Math.floor(timestamp/1000)*1000).toISOString().replace('.000Z','Z');
  const embed = (markup: string) => ({
    url, author_url:'https://x.com/thsottiaux',type:'rich',provider_name:'X',
    html:'<blockquote class="twitter-tweet" data-dnt="true"><p lang="en" dir="ltr">'+markup+
      '</p>&mdash; Example (@thsottiaux) <a href="'+url+'?ref_src=twsrc%5Etfw">'+day+'</a></blockquote>\n\n',
  });
  const full = (text:string) => ({status:{type:'status',id,url,text,created_timestamp:Math.floor(timestamp/1000),author:{screen_name:'thsottiaux'}}});
  return {id,url,instant,x,fx,embed,full,day};
}

export const genericPost = 'Reset landing tomorrow by 4pm PST.';
export const streamPost = 'Livestream at 11am PST. Something fast.';
export const longStart = 'Details about our release and the new plan. '.repeat(6);
