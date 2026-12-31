/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex --
   the picture region scrolls when zoomed, so the keyboard must reach it, and its boxes are picked by events that
   bubble to it; each box is given its own button role and tabindex when the picture is placed */
import { useApi } from '@backstage/core-plugin-api';
import { sanitiseSvg } from '@gpachnanda/plugin-topologue-common';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { topologueApiRef, type EntityName } from '../api/TopologueClient';
import { Notice } from './Notice';
import { fitDrawing } from './fitDrawing';
import { control } from './link';
import { Selected } from './Selected';
import { TextForm } from './TextForm';
import { useAsync } from './useAsync';

const MIN = 50;
const MAX = 400;
const STEP = 25;

const pathOf = (target: EventTarget) =>
  (target as Element).closest('[data-path]')?.getAttribute('data-path');

/**
 * One picture, shown as a picture or as text (TOPO-UI-2), with its elements pickable by pointer and by keyboard
 * (TOPO-UI-5) and zoomed by buttons, or by the wheel with Ctrl held (TOPO-UI-6).
 */
export function PictureView(props: {
  entity: EntityName;
  /** the file of the export; not needed when `svg` is given */
  file?: string;
  /** a picture that is already in hand, such as the diagram of the catalog */
  svg?: string;
  workspace: string | undefined;
  /** the element picked when the view opens, as a search result asks for (TOPO-SRCH-1) */
  initialPath?: string;
}) {
  const api = useApi(topologueApiRef);
  const { entity, file = '', svg } = props;
  const [mode, setMode] = useState<'picture' | 'text'>('picture');
  const [percent, setPercent] = useState(100);
  const [picked, setPicked] = useState<
    { path: string; label?: string } | undefined
  >(props.initialPath ? { path: props.initialPath } : undefined);
  const region = useRef<HTMLDivElement>(null);
  const loaded = useAsync(
    () =>
      svg === undefined ? api.picture(entity, file) : Promise.resolve(svg),
    [api, entity.namespace, entity.kind, entity.name, file, svg],
  );
  // the backend made it safe; it is made safe again here, because this is where it is put in the page
  const html = useMemo(
    () => (loaded.value === undefined ? '' : sanitiseSvg(loaded.value)),
    [loaded.value],
  );
  // one read of the catalog marks every element, instead of one for each pick; a failed read marks none (TOPO-UI-7)
  const entities = useAsync(
    () =>
      api
        .entitiesByPath(props.workspace)
        .catch((): Record<string, string> => ({})),
    [api, props.workspace],
  ).value;
  const showing = mode === 'picture' && loaded.value !== undefined;

  useEffect(() => {
    const root = region.current;
    if (!root) return;
    const drawing = root.querySelector('svg');
    if (drawing) {
      // a picture with focusable boxes is a group, not one image
      drawing.setAttribute('role', 'group');
      fitDrawing(drawing);
    }
    root.querySelectorAll('[data-path]').forEach(el => {
      const linked = Boolean(entities?.[el.getAttribute('data-path')!]);
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('data-linked', String(linked));
      // the title is part of the name a box gets from what it holds, so it says in words whether the catalog has a
      // page for it, and the name still holds the words the box shows (WCAG 2.5.3)
      const title =
        el.querySelector('title') ??
        el.insertBefore(
          document.createElementNS('http://www.w3.org/2000/svg', 'title'),
          el.firstChild,
        );
      if (!el.hasAttribute('data-name'))
        el.setAttribute('data-name', title.textContent!.trim());
      title.textContent = `${
        el.getAttribute('data-name') || el.getAttribute('data-path')
      }. ${linked ? 'In the catalog' : 'Diagram only'}`;
    });
  }, [html, showing, entities]);

  useEffect(() => {
    const root = region.current;
    if (!root) return undefined;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setPercent(p =>
        Math.min(MAX, Math.max(MIN, p + (e.deltaY < 0 ? STEP : -STEP))),
      );
    };
    // not passive, so that the page itself does not zoom as well
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [showing]);

  const labelOf = (path: string) =>
    region.current
      ?.querySelector(`[data-path="${CSS.escape(path)}"]`)
      ?.getAttribute('data-name') || undefined;
  const pick = (e: MouseEvent) => {
    const path = pathOf(e.target);
    if (path) setPicked({ path, label: labelOf(path) });
  };
  const key = (e: KeyboardEvent) => {
    const path = pathOf(e.target);
    if (path && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setPicked({ path, label: labelOf(path) });
    }
  };

  return (
    <div>
      <div role="group" aria-label="Show as">
        {(['picture', 'text'] as const).map(m => (
          <button
            style={control}
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
          >
            {m === 'picture' ? 'Picture' : 'Text'}
          </button>
        ))}
      </div>
      <Selected
        path={picked?.path}
        label={picked?.label}
        entities={entities}
        hint={
          mode === 'picture'
            ? 'Pick an element in the picture. Elements with an underlined name have a catalog page; the others appear only in the diagram.'
            : 'Select an element in the list.'
        }
      />
      {loaded.error && <Notice alert>{loaded.error.message}</Notice>}
      {mode === 'text' ? (
        <TextForm
          entity={entity}
          file={file}
          svg={svg}
          entities={entities}
          onPick={(path, label) => setPicked({ path, label })}
        />
      ) : (
        showing && (
          <>
            <div role="group" aria-label="Zoom">
              <button
                type="button"
                style={control}
                disabled={percent <= MIN}
                onClick={() => setPercent(p => p - STEP)}
              >
                Zoom out
              </button>
              <span>{percent}%</span>
              <button
                type="button"
                style={control}
                disabled={percent >= MAX}
                onClick={() => setPercent(p => p + STEP)}
              >
                Zoom in
              </button>
              <button
                type="button"
                style={control}
                onClick={() => setPercent(100)}
              >
                Reset zoom
              </button>
            </div>
            <style>
              {'[data-linked="true"] text { text-decoration: underline; }'}
            </style>
            {/* the scrolling area can be reached by keyboard, so that a zoomed picture can be scrolled */}
            <div
              ref={region}
              role="region"
              aria-label="Picture"
              tabIndex={0}
              style={{ overflow: 'auto', maxHeight: '70vh' }}
              onClick={pick}
              onKeyDown={key}
            >
              <div
                style={{ width: `${percent}%` }}
                // eslint-disable-next-line react/no-danger
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          </>
        )
      )}
    </div>
  );
}
