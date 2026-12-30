import type { IncomingMessage } from 'node:http';
import { parseGamePath, ROOM_CODE_LENGTH, type GameId } from '@party/shared';

/** What a messenger shows under a link to the site. In Russian: it asks for the page without anybody's language. */
interface LinkPreview {
  title: string;
  description: string;
}

const SITE: LinkPreview = {
  title: 'Игры для компании',
  description: 'Все заходят с телефонов по коду. Ничего скачивать не надо.',
};

/** The lines are those of the home page's cards (web/src/home/texts/ru.ts); e2e/link-preview.spec.ts compares them. */
const GAME_PREVIEWS: Record<GameId, LinkPreview> = {
  spy: { title: 'Шпион', description: 'Все знают слово, кроме одного. Вычислите, кто блефует' },
  who: { title: 'Кто из нас?', description: 'Вопросы друг о друге, дуэли шуток и враньё, в которое все верят' },
};

const PACKS: LinkPreview = {
  title: 'Свои паки для «Шпиона»',
  description: 'Придумайте свои локации и слова и поделитесь ими с друзьями',
};

const CODE = new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`, 'i');

/** By the address alone: whether there is such a room, the preview does not say. */
export function previewOf(pathname: string): LinkPreview {
  if (pathname === '/packs' || pathname.startsWith('/packs/')) return PACKS;
  const route = parseGamePath(pathname);
  if (!route) return SITE;
  const game = GAME_PREVIEWS[route.game.id];
  // Only what can be a code gets into the page, never any other text from the address.
  if (route.stats || !CODE.test(route.code)) return game;
  return { title: `${game.title} · комната ${route.code.toUpperCase()}`, description: 'Тебя зовут играть' };
}

/** The address the visitor sees, for the picture: messengers want a full one. null: the Host header is not a host. */
export function originOf(req: IncomingMessage): string | null {
  const host = req.headers.host ?? '';
  if (!/^[a-z\d.-]+(:\d+)?$/i.test(host)) return null;
  // The tunnel ends HTTPS and says so here.
  return `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => ESCAPES[char]!);

/** In web/index.html; between them are the site's own title and description, for the dev server. */
const PLACE = /<!-- preview -->[\s\S]*?<!-- \/preview -->/;

/** The page with the title, the description and the Open Graph tags of this address. */
export function withPreview(html: string, pathname: string, origin: string | null): string {
  const { title, description } = previewOf(pathname);
  const og: Record<string, string> = {
    'og:type': 'website',
    'og:site_name': SITE.title,
    'og:title': title,
    'og:description': description,
    ...(origin && {
      'og:image': `${origin}/preview.png`,
      'og:image:width': '1200',
      'og:image:height': '630',
    }),
  };
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    ...Object.entries(og).map(([name, value]) => `<meta property="${name}" content="${escapeHtml(value)}" />`),
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
  return html.replace(PLACE, () => tags);
}
