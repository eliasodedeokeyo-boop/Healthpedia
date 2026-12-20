import React from 'react';

// Modular anatomy diagram. Every clickable shape has an `id` that an administrator links to an
// Anatomy/Organ record through its "Diagram shape id" field. New layers or shapes are added here
// (or replaced with a 3D engine later) without touching the rest of the app.
// All artwork is original, drawn for this project.

export interface Layer { id: string; label: { en: string; sw: string }; default: boolean }
export const LAYERS: Layer[] = [
  { id: 'muscle', label: { en: 'Muscles', sw: 'Misuli' }, default: false },
  { id: 'skeleton', label: { en: 'Skeleton', sw: 'Mifupa' }, default: false },
  { id: 'organs', label: { en: 'Organs', sw: 'Viungo vya ndani' }, default: true },
  { id: 'vessels', label: { en: 'Blood vessels', sw: 'Mishipa ya damu' }, default: false },
  { id: 'nerves', label: { en: 'Nerves', sw: 'Neva' }, default: false }
];

export interface ShapeInfo { id: string; layer: string; label: { en: string; sw: string } }
export const SHAPES: ShapeInfo[] = [
  { id: 'brain', layer: 'organs', label: { en: 'Brain', sw: 'Ubongo' } }, { id: 'lungs', layer: 'organs', label: { en: 'Lungs', sw: 'Mapafu' } },
  { id: 'heart', layer: 'organs', label: { en: 'Heart', sw: 'Moyo' } }, { id: 'liver', layer: 'organs', label: { en: 'Liver', sw: 'Ini' } },
  { id: 'stomach', layer: 'organs', label: { en: 'Stomach', sw: 'Tumbo' } }, { id: 'kidneys', layer: 'organs', label: { en: 'Kidneys', sw: 'Figo' } },
  { id: 'intestines', layer: 'organs', label: { en: 'Intestines', sw: 'Utumbo' } }, { id: 'bladder', layer: 'organs', label: { en: 'Urinary bladder', sw: 'Kibofu cha mkojo' } },
  { id: 'skull', layer: 'skeleton', label: { en: 'Skull', sw: 'Fuvu la kichwa' } }, { id: 'spine', layer: 'skeleton', label: { en: 'Vertebral column', sw: 'Uti wa mgongo' } },
  { id: 'ribcage', layer: 'skeleton', label: { en: 'Rib cage', sw: 'Mbavu' } }, { id: 'pelvis', layer: 'skeleton', label: { en: 'Pelvis', sw: 'Nyonga' } },
  { id: 'arm-bones', layer: 'skeleton', label: { en: 'Arm bones', sw: 'Mifupa ya mkono' } }, { id: 'leg-bones', layer: 'skeleton', label: { en: 'Leg bones', sw: 'Mifupa ya mguu' } },
  { id: 'pectoral', layer: 'muscle', label: { en: 'Pectoral muscles', sw: 'Misuli ya kifua' } }, { id: 'abdominal', layer: 'muscle', label: { en: 'Abdominal muscles', sw: 'Misuli ya tumbo' } },
  { id: 'deltoid', layer: 'muscle', label: { en: 'Deltoid muscles', sw: 'Misuli ya bega' } }, { id: 'quadriceps', layer: 'muscle', label: { en: 'Quadriceps', sw: 'Misuli ya paja' } },
  { id: 'aorta', layer: 'vessels', label: { en: 'Aorta and major arteries', sw: 'Aota na mishipa mikuu' } }, { id: 'vena-cava', layer: 'vessels', label: { en: 'Venae cavae and major veins', sw: 'Vena kuu' } },
  { id: 'spinal-cord', layer: 'nerves', label: { en: 'Spinal cord', sw: 'Uti wa mgongo (neva)' } }, { id: 'peripheral-nerves', layer: 'nerves', label: { en: 'Peripheral nerves', sw: 'Neva za pembeni' } }
];

interface Props { visible: Set<string>; selected: string | null; affected: Set<string>; onSelect: (id: string) => void; opacity: number }

export function BodyDiagram({ visible, selected, affected, onSelect, opacity }: Props) {
  const S = (id: string, fill: string, stroke: string, el: React.ReactElement) => React.cloneElement(el, {
    className: 'shape' + (selected === id ? ' sel' : ''), 'data-id': id, onClick: (e: React.MouseEvent) => { e.stopPropagation(); onSelect(id); },
    fill: affected.has(id) ? '#d9534f' : fill, stroke, strokeWidth: 1.6, role: 'button', tabIndex: 0, 'aria-label': SHAPES.find(s => s.id === id)?.label.en,
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') onSelect(id); }
  });
  const ribs = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const y = 108 + i * 11, w = 36 + (i < 5 ? i * 4 : (6 - i) * 6 + 20);
    return <path key={i} d={`M150 ${y} Q${150 - w} ${y - 4} ${150 - w - 2} ${y + 22} M150 ${y} Q${150 + w} ${y - 4} ${150 + w + 2} ${y + 22}`} fill="none" />;
  });
  return (
    <svg viewBox="0 0 300 640" onClick={() => onSelect('')} role="group" aria-label="Human body diagram">
      <path d="M150 84 L128 92 Q96 98 86 120 L70 230 Q66 246 74 250 L86 250 L100 170 L104 330 L98 590 L92 612 L124 612 L134 480 L150 400 L166 480 L176 612 L208 612 L202 590 L196 330 L200 170 L214 250 L226 250 Q234 246 230 230 L214 120 Q204 98 172 92 Z" fill="#f2dcc8" stroke="#c9a98a" strokeWidth="1.5" />
      <ellipse cx="150" cy="46" rx="30" ry="38" fill="#f2dcc8" stroke="#c9a98a" strokeWidth="1.5" />
      <g opacity={opacity}>
        {visible.has('muscle') && <g>
          {S('pectoral', '#d98a8a', '#a35a5a', <path d="M148 104 Q118 100 104 124 Q118 146 148 140Z M152 104 Q182 100 196 124 Q182 146 152 140Z" />)}
          {S('deltoid', '#d98a8a', '#a35a5a', <path d="M104 100 Q86 104 84 130 Q98 134 106 118Z M196 100 Q214 104 216 130 Q202 134 194 118Z" />)}
          {S('abdominal', '#d98a8a', '#a35a5a', <path d="M130 146h40v90h-40z M130 168h40 M130 192h40 M130 214h40 M150 146v90" />)}
          {S('quadriceps', '#d98a8a', '#a35a5a', <path d="M108 340 Q104 420 120 470 L140 470 Q146 410 146 340Z M192 340 Q196 420 180 470 L160 470 Q154 410 154 340Z" />)}
        </g>}
        {visible.has('skeleton') && <g>
          {S('skull', '#f4efe6', '#8a8272', <path d="M150 12 C128 12 122 34 126 50 C128 60 134 64 138 68 L138 76 L162 76 L162 68 C166 64 172 60 174 50 C178 34 172 12 150 12Z" />)}
          {S('spine', 'none', '#8a8272', <path d="M150 86 V330" strokeDasharray="6 3" strokeWidth="7" />)}
          {S('ribcage', 'none', '#8a8272', <g>{ribs}<path d="M150 104 V176" strokeWidth="5" /></g>)}
          {S('pelvis', '#f4efe6', '#8a8272', <path d="M108 318 Q150 352 192 318 L188 340 Q150 366 112 340Z" />)}
          {S('arm-bones', 'none', '#8a8272', <path d="M100 104 L76 246 M200 104 L224 246" strokeWidth="6" strokeLinecap="round" />)}
          {S('leg-bones', 'none', '#8a8272', <path d="M126 340 L116 600 M174 340 L184 600" strokeWidth="7" strokeLinecap="round" />)}
        </g>}
        {visible.has('organs') && <g>
          {S('brain', '#e9a7b8', '#a65b72', <ellipse cx="150" cy="38" rx="22" ry="18" />)}
          {S('lungs', '#9ec7e8', '#4e86b0', <path d="M142 110 Q108 106 106 150 Q106 192 140 192 Q146 150 142 110Z M158 110 Q192 106 194 150 Q194 192 160 192 Q154 150 158 110Z" />)}
          {S('heart', '#d9534f', '#8f2f2c', <path d="M156 150 C146 140 132 152 143 168 L156 186 L170 168 C180 152 166 140 156 150Z" />)}
          {S('liver', '#b5703e', '#7a4519', <path d="M102 198 Q130 188 160 198 Q152 226 128 228 Q106 224 102 198Z" />)}
          {S('stomach', '#e8b07a', '#a86a2c', <path d="M162 198 Q190 198 188 222 Q184 244 162 240 Q150 226 162 198Z" />)}
          {S('kidneys', '#9b4a4a', '#5e2525', <path d="M112 232a7 12 0 1 0 .1 0Z M188 232a7 12 0 1 0 .1 0Z" />)}
          {S('intestines', '#f0c3a0', '#b07a52', <g><rect x="116" y="250" width="68" height="62" rx="20" /><path d="M126 264h48M126 280h48M126 296h48" fill="none" stroke="#b07a52" /></g>)}
          {S('bladder', '#f1d36c', '#a8892a', <ellipse cx="150" cy="330" rx="12" ry="10" />)}
        </g>}
        {visible.has('vessels') && <g>
          {S('aorta', 'none', '#c62828', <path d="M154 150 V330 L130 400 M154 330 L174 400 M154 112 L142 80 M100 120 L84 240 M200 120 L216 240 M138 400 L126 590 M172 400 L184 590" strokeWidth="3.2" fill="none" />)}
          {S('vena-cava', 'none', '#1565c0', <path d="M146 150 V330 L124 404 M146 330 L166 404 M146 112 L158 80 M106 120 L92 240 M194 120 L208 240 M132 404 L120 590 M178 404 L190 590" strokeWidth="2.6" fill="none" />)}
        </g>}
        {visible.has('nerves') && <g>
          {S('spinal-cord', 'none', '#e0a800', <path d="M150 54 V330" strokeWidth="3" fill="none" />)}
          {S('peripheral-nerves', 'none', '#e0a800', <path d="M150 110 L108 120 L90 240 M150 110 L192 120 L210 240 M150 330 L128 420 L122 590 M150 330 L172 420 L178 590" strokeWidth="2" fill="none" strokeDasharray="4 2" />)}
        </g>}
      </g>
    </svg>
  );
}
