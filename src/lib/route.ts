import { useEffect, useState } from 'react';

/** 用 hash 當路由（GitHub Pages 不需設定）：#/cn/dong-han → ['cn', 'dong-han'] */
export function useRoute(): string[] {
  const parse = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const href = (...parts: string[]) => '#/' + parts.join('/');

export function useDocTitle(title: string) {
  useEffect(() => { document.title = title; }, [title]);
}
