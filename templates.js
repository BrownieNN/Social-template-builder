import { thoughtLeadershipTemplates } from "./thought-leadership.js";
import { agencyEventsTemplates } from "./agency-events.js";
import { workAwardsTemplates } from "./work-awards.js";
import { awardsTemplates } from "./awards.js";
import { textOnlyTemplates } from "./text-only.js";
import { hiringTemplates } from "./hiring.js";
import { blankTemplates } from "./blank.js";
export const width = 1080;
export const height = 1350;

export const templates = [
  {
    id: 'full-bleed', figmaId: '5:3', category: 'People Spotlight', title: 'Full-bleed', textRight: 1033.5,
    photo: { id: '5:4', editable: true, x: 0, y: 0, w: 1080, h: 1350, crop: [.643845916, .885245919, .156192243, .114098363] },
    name: { id: '5:5', value: 'Jonathan\nMorrell', x: 59, height: 194, badgeGap: 50, size: 120, leading: 110, tracking: -.1, color: '#f9f6e3' },
    role: { id: '5:8', value: 'SENIOR BRAND DESIGNER', x: 46, y: 1065, h: 62, left: 33, right: 29, color: '#f9f6e3' },
    parade: { src: 'parade-cream.svg', x: 736, y: 1133.853394, w: 297.5, h: 163.646591, front: true },
  },
  {
    id: 'green', figmaId: '5:10', category: 'People Spotlight', title: 'Green', textRight: 1031,
    background: '#10e086',
    photo: { id: '5:12', editable: true, x: 471, y: 50, w: 559, h: 638, crop: [.591759801, .750989139, .178556904, .109790377] },
    name: { id: '5:13', value: 'Aldo\nFerretto', x: 47, height: 308, badgeGap: 51, size: 190, leading: 175, tracking: -.85, color: '#ffff75' },
    role: { id: '5:16', value: 'CREATIVE DIRECTOR', x: 48, y: 1225, h: 62, left: 39, right: 44, color: '#ffff75' },
    parade: { src: 'parade-yellow.svg', x: 42, y: 47, w: 344.5, h: 189.5 },
  },
  {
    id: 'pink-parade', figmaId: '5:17', category: 'People Spotlight', title: 'Pink Parade', textRight: 954,
    background: '#ff98ec',
    photo: { id: '5:19', editable: true, x: 52, y: 50, w: 977, h: 1249, crop: [.667938292, .949474990, .151565239, .045136929] },
    name: { id: '5:20', value: 'Jonathan\nMorrell', x: 127, height: 194, badgeGap: 50, size: 120, leading: 110, tracking: -.1, color: '#f9f6e3' },
    role: { id: '5:23', value: 'SENIOR BRAND DESIGNER', x: 125, y: 1165, h: 62, left: 33.5, right: 29.5, color: '#ffffff' },
    parade: { src: 'parade-red.svg', x: -1350.969482, y: -163.195526, w: 2940.289063, h: 1609.422363 },
  },
];

templates.push(...hiringTemplates, ...textOnlyTemplates, ...awardsTemplates, ...workAwardsTemplates, ...agencyEventsTemplates, ...thoughtLeadershipTemplates, ...blankTemplates);
