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

/**
 * Lets a picture take the width of the place it is put in, and keep its shape: the fixed size the export gave it is
 * dropped, and the viewBox does the scaling. Without this a wide picture is cut off by the box around it.
 */
export function fitDrawing(drawing: Element) {
  drawing.removeAttribute('width');
  drawing.removeAttribute('height');
  drawing.setAttribute('style', 'display:block;width:100%;height:auto');
}
