// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { createCommunity } from '../../src/tool/community';
import { access } from '../../src/tool/client';
import { currentTime, feedFixture } from '../fixtures/public-feed';

it('picks up a first optional grant from History and finishes the pending status check exactly once',async()=>{
  const doc=new DOMParser().parseFromString(readFileSync('src/tool/tool.html','utf8'),'text/html');
  document.body.replaceChildren(...doc.body.children);
  const dialog=document.querySelector('dialog')!;
  dialog.showModal=()=>{dialog.open=true;};
  const history=document.querySelector<HTMLButtonElement>('#archive-open')!;
  const refresh=document.querySelector<HTMLButtonElement>('#archive-refresh')!;
  const {status,history:records}=feedFixture();
  let allowed=false;
  const contains=vi.fn(async()=>allowed);
  const request=vi.fn().mockResolvedValueOnce(false).mockImplementation(async()=>allowed=true);
  const get=vi.fn<typeof fetch>().mockImplementation(async url=>
    Response.json(String(url).endsWith('/status')?status:records));
  vi.stubGlobal('fetch',get);
  vi.stubGlobal('chrome',{permissions:{contains,request}});
  vi.spyOn(Date,'now').mockReturnValue(Date.parse(currentTime));
  try {
    const news=createCommunity(true,()=>{news.paint('Europe/London',Date.now(),true,true);});
    news.start();
    await vi.waitFor(()=>expect(history.disabled).toBe(false));
    expect(contains).toHaveBeenCalledWith(access);
    expect(request).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    history.click();
    await vi.waitFor(()=>expect(refresh.disabled).toBe(false));
    expect(request).toHaveBeenCalledWith(access);
    expect(get).not.toHaveBeenCalled();
    refresh.click();
    await vi.waitFor(()=>expect(document.querySelector('#local-time')?.textContent).toBe('2026-12-20 00:00'));
    expect(document.querySelectorAll('.archive-row')).toHaveLength(2);
    expect(get.mock.calls.map(([url])=>url)).toEqual([
      'https://tibo.cc/api/v1/resets?limit=100',
      'https://tibo.cc/api/v1/status',
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  }
});
