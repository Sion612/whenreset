// Invented posts and IDs only. None of these URLs should be navigated in the tests.
export const post = 'News! Reset landing tomorrow by 4pm PST. Enjoy v2.3!';
export const original = 'https://x.com/example/status/12345';
export const reportedAt = '2026-12-19T05:41:43.000Z';
export const sourceDeadline = '2026-12-20T00:00:00.000Z';
export const currentTime = '2026-12-19T13:38:00Z';

export function feedFixture() {
  const scheduled = {
    id: '12345', status:'scheduled', reset_type: 'regular',
    text: post + ' https://t.co/xyz', announced_at: reportedAt, scheduled_for: sourceDeadline,
    source: { type:'x_post', url: original },
  };
  const latest = {
    id:'10001', reset_type:'banked', text:'Extra credit was announced.',
    announced_at:'2026-12-12T04:09:55.000Z', source:{ type:'x_post', url:'https://x.com/example/status/10001' },
  };
  const older = {
    id:'10000', reset_type:'regular', text:'The previous window closed.',
    announced_at:'2026-12-01T12:15:32.000Z', source:{ type:'x_post', url:'javascript:alert(1)' },
  };
  const status = {
    data:{ scheduled_reset:scheduled, latest_reset:latest, active_watch:{expires_at:'2026-12-22T16:00Z'} },
    meta:{generated_at:currentTime},
  };
  const history = { data:[latest, older], meta:{generated_at:currentTime} };
  return {status, history, latest, scheduled, older};
}
