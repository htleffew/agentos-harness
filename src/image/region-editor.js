import { h } from '../ui/dom.js';

/** Two points on the original photo, in either order, define a pixel rectangle. */
export function regionFromPoints(first, second, width, height) {
    const bound = (n, max) => Math.max(0, Math.min(max, Math.round(n)));
    const x = bound(Math.min(first.x, second.x), width), y = bound(Math.min(first.y, second.y), height);
    const right = bound(Math.max(first.x, second.x), width), bottom = bound(Math.max(first.y, second.y), height);
    return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

export function selectPictureRegion(image, { stage, controls, note, submit, cancel }) {
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!width || !height) { note.textContent = 'Wait for the picture to load, then choose Edit an area.'; return; }
    const canvas = h('canvas', { width, height, 'aria-label': 'Area selection preview. Tap two opposite corners, or enter pixel coordinates below.' });
    const ctx = canvas.getContext('2d');
    const fields = {};
    let first = null, region = null, sending = false;
    const prompt = h('textarea', { 'aria-label': 'Change inside selected area', placeholder: 'What should change here?' });
    const draw = h('button', { type: 'button', class: 'ri-picture-btn', disabled: true }, 'Draw area edit');
    const paint = () => {
        ctx.drawImage(image, 0, 0);
        ctx.lineWidth = Math.max(2, width / 230);
        if (region) {
            ctx.fillStyle = 'rgba(0, 0, 0, .4)';
            ctx.fillRect(0, 0, width, height);
            const { x, y, width: w, height: h } = region;
            ctx.drawImage(image, x, y, w, h, x, y, w, h);
            ctx.strokeStyle = 'white';
            ctx.strokeRect(x, y, w, h);
        } else if (first) {
            ctx.fillStyle = 'white'; ctx.strokeStyle = 'black';
            ctx.beginPath(); ctx.arc(first.x, first.y, width / 90, 0, 2*Math.PI); ctx.fill(); ctx.stroke();
        }
        draw.disabled = sending || !region || !prompt.value.trim();
    };
    const readFields = () => {
        first = null;
        const values = Object.fromEntries(Object.entries(fields).map(([k, input]) => [k, input.valueAsNumber]));
        const valid = Object.values(values).every(Number.isInteger) && values.x >= 0 && values.y >= 0 &&
            values.width > 0 && values.height > 0 && values.x+values.width <= width && values.y+values.height <= height;
        region = valid ? values : null;
        paint();
    };
    const labels = { x: 'Left', y: 'Top', width: 'Width', height: 'Height' };
    const coordinates = h('details', {}, h('summary', {}, 'Pixel coordinates'));
    for (const [key, label] of Object.entries(labels)) {
        fields[key] = h('input', { type: 'number', inputMode: 'numeric', min: key === 'width' || key === 'height' ? 1 : 0, onInput: readFields });
        coordinates.append(h('label', {}, label, fields[key]));
    }
    canvas.addEventListener('click', e => {
        if (sending) return;
        const box = canvas.getBoundingClientRect();
        const p = { x: (e.clientX-box.left)*width/box.width, y: (e.clientY-box.top)*height/box.height };
        if (!first) {
            region = null; first = p;
            for (const field of Object.values(fields)) field.value = '';
            note.textContent = 'Tap the opposite corner.';
        } else {
            region = regionFromPoints(first, p, width, height);
            if (region) {
                first = null;
                for (const k of Object.keys(fields)) fields[k].value = region[k];
                note.textContent = 'The highlighted area will be edited. Tap to select it again.';
            }
        }
        paint();
    });
    prompt.addEventListener('input', paint);
    draw.addEventListener('click', async () => {
        if (draw.disabled) return;
        sending = true; paint();
        try { await submit({ ...region }, prompt.value.trim()); }
        catch (err) { note.textContent = err.message; }
        finally { sending = false; paint(); }
    });
    stage.classList.remove('ri-picture-pair');
    stage.replaceChildren(canvas);
    controls.replaceChildren(prompt, coordinates, draw, h('button', { type: 'button', class: 'ri-picture-btn', onClick: cancel }, 'Cancel area edit'));
    note.textContent = 'Tap two opposite corners of the area you want to change.';
    paint();
}
