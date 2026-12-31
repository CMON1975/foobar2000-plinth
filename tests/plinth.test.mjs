import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlinth, FRAME, textWidth } from './foobar.mjs';

const TRACK = { title: 'Strobe', artist: 'deadmau5', album: 'For Lack of a Better Name · 2009', length: 637 };
// Too long for the bar, which then stays at its widest, 560.
const LONG = { ...TRACK, title: 'Some Chords (Dillon Francis Remix) [Extended Club Mix] featuring Somebody Else Entirely' };

const panelSize = (env) => [env.panel.Width, env.panel.Height];
const lockedAt = (env) => {
	const { win } = env;
	return win.MinSize && win.MaxSize && win.MinWidth === win.Width && win.MaxWidth === win.Width
		&& win.MinHeight === win.Height && win.MaxHeight === win.Height;
};

test('the miniplayer button in the full window opens the 459x139 mini, captionless, locked and on top', () => {
	const env = loadPlinth({ track: TRACK });
	env.click('mini');
	assert.equal(env.state.mini, true);
	assert.deepEqual(panelSize(env), [459, 139]);
	assert.equal(env.win.FrameStyle, FRAME.NoCaption);
	assert.equal(env.win.thick, false, 'the resizable frame is dropped');
	assert.deepEqual([env.win.X, env.win.Y], [100, 80], 'opens where the window was');
	assert.ok(lockedAt(env), 'size locked');
	assert.equal(env.fb.AlwaysOnTop, true);
});

// ---- the bar: one row, a third press of the miniplayer button -------------------------------
const toBar = (env) => {
	env.click('mini');
	env.click('mini');
	return env;
};
const titleText = (log, match) => log.find((d) => d.op === 'text' && match(d.str));

test('the miniplayer button in the mini turns the window into the bar, 560x32 at most, captionless, locked and on top', () => {
	const env = toBar(loadPlinth({ track: LONG }));
	assert.deepEqual(panelSize(env), [560, 32]);
	assert.equal(env.win.FrameStyle, FRAME.NoCaption);
	assert.equal(env.win.thick, false, 'no resizable frame');
	assert.ok(lockedAt(env), 'size locked');
	assert.equal(env.fb.AlwaysOnTop, true);
});

test('the miniplayer button in the bar restores the full window: place, size, frame and on-top setting', () => {
	const env = toBar(loadPlinth({ track: TRACK, onTop: false }));
	env.click('mini');
	assert.equal(env.state.mini, false);
	assert.deepEqual([env.win.X, env.win.Y, env.win.Width, env.win.Height], [100, 80, 1280, 860]);
	assert.equal(env.win.FrameStyle, FRAME.Default);
	assert.equal(env.win.thick, true, 'resizable frame back');
	assert.equal(env.win.MinSize || env.win.MaxSize, false, 'size unlocked');
	assert.equal(env.fb.AlwaysOnTop, false);
});

test('the bar is one row: shuffle, repeat, miniplayer, back, play, forward, volume icon and line, title, star', () => {
	const env = toBar(loadPlinth({ track: TRACK }));
	const log = env.paint();
	const { L } = env;
	const title = titleText(log, (s) => s === TRACK.title);
	assert.ok(title, 'title drawn');
	const row = ['shuffle', 'repeat', 'mini', 'prev', 'play', 'next', 'volIcon', 'volBar'].map((id) => ({ id, ...L[id] }));
	row.push({ ...title, id: 'title' }, { ...L.fav, id: 'fav' });
	for (const r of row) {
		assert.ok(r.x >= 0 && r.x + r.w <= env.panel.Width, `${r.id} inside the bar's width`);
		assert.ok(r.y >= 0 && r.y + r.h <= env.panel.Height, `${r.id} inside the bar's height`);
	}
	for (let i = 1; i < row.length; i++) assert.ok(row[i - 1].x + row[i - 1].w <= row[i].x, `${row[i - 1].id} before ${row[i].id}`);
});

test('a title too long for the bar keeps it at 560, running up to the star, which stays inside the edge', () => {
	const env = toBar(loadPlinth({ track: LONG }));
	assert.equal(env.panel.Width, 560);
	const title = titleText(env.paint(), (s) => s === LONG.title);
	assert.ok(title, 'title drawn whole, for the slot to cut');
	const fav = env.L.fav;
	assert.equal(fav.x, title.x + title.w, 'star right after the slot');
	assert.ok(fav.x + fav.w <= env.panel.Width, 'star inside the bar');
	assert.ok(env.panel.Width - (fav.x + fav.w) < 30, 'title runs up to the right edge');
});

test('the bar draws no art, artist, album, seek line or times, and playback ticks need none of them', () => {
	const env = toBar(loadPlinth({ track: TRACK }));
	env.fb.PlaybackTime = 75;
	const log = env.paint();
	const texts = log.filter((d) => d.op === 'text').map((d) => d.str);
	assert.ok(!texts.includes(TRACK.artist), 'no artist');
	assert.ok(!texts.includes(TRACK.album), 'no album');
	assert.ok(!texts.some((s) => /^−?\d+:\d\d$/.test(s)), 'no times');
	assert.ok(!texts.includes(String.fromCharCode(0xe122)) && !log.some((d) => d.op === 'image'), 'no art');
	assert.ok(log.filter((d) => d.op === 'rect' && d.h === 2).every((d) => d.x === env.L.volBar.x), 'no seek line');
	env.call('on_playback_time', 76);
	env.call('on_playback_seek', 80);
});

test('in the bar the title and the gaps drag the window, the title opens the track menu, and nothing seeks', () => {
	const env = toBar(loadPlinth({ track: TRACK }));
	env.paint();
	const { L, win } = env;
	const mid = Math.floor(env.panel.Height / 2);
	const press = (x, y) => {
		env.call('on_mouse_lbtn_down', x, y);
		env.call('on_mouse_lbtn_up', x, y);
	};
	press(L.title.x + 4, mid);
	assert.equal(win.moveStarts, 1, 'the title drags');
	const gapL = L.mini.x + L.mini.w, gapR = L.prev.x;
	assert.ok(gapR > gapL, 'a gap between the groups');
	press(Math.floor((gapL + gapR) / 2), mid);
	assert.equal(win.moveStarts, 2, 'the gap drags');
	assert.equal(env.call('on_mouse_rbtn_up', L.title.x + 4, mid), true, 'the title opens the track menu');
	for (let y = 0; y < env.panel.Height; y++) {
		for (let x = 0; x < env.panel.Width; x++) assert.notEqual(env.call('hitTest', x, y), 'seek');
	}
});

test('the bar and the mini each reopen where they were left, and the bar starts where the mini was', () => {
	const env = loadPlinth({ track: TRACK });
	const at = () => [env.win.X, env.win.Y];
	const drag = (x, y) => env.win.Move(x, y, env.win.Width, env.win.Height);
	env.click('mini');
	drag(300, 200);
	env.click('mini');
	assert.deepEqual(at(), [300, 200], 'the bar opens on the mini');
	drag(500, 40);
	env.click('mini'); // full
	env.click('mini');
	assert.deepEqual(at(), [300, 200], 'the mini is back in its place');
	env.click('mini');
	assert.deepEqual(at(), [500, 40], 'the bar is back in its place');
});

test('foobar2000 reopens as the bar when it closed as the bar', () => {
	const first = toBar(loadPlinth({ track: LONG }));
	const { X: x, Y: y, Width: w, Height: h } = first.win;
	const env = loadPlinth({ track: LONG, props: { ...first.props }, rect: { x, y, w, h } });
	assert.deepEqual(panelSize(env), [560, 32]);
	assert.equal(env.win.FrameStyle, FRAME.NoCaption);
	assert.ok(lockedAt(env), 'size locked');
});

test('with Columns UI toolbars showing that are taller than the bar, the bar still gets a 560x32 panel', () => {
	const env = toBar(loadPlinth({ track: LONG, chrome: 58 }));
	assert.deepEqual(panelSize(env), [560, 32]);
	assert.ok(lockedAt(env), 'size locked');
});

test('the miniplayer button pressed again before the mini has dropped its frame still ends as a 560x32 bar', () => {
	const env = loadPlinth({ track: LONG });
	env.click('mini', 100); // the frame goes 300 ms after the mini opens
	env.click('mini');
	assert.deepEqual(panelSize(env), [560, 32]);
	assert.equal(env.win.thick, false, 'no resizable frame');
	assert.ok(lockedAt(env), 'size locked');
});

// ---- the bar's width follows the title ----------------------------------------------------
const STAR = String.fromCharCode(0xe176);
// The right edge of the star's ink: the glyph is centred in its button.
const starInkRight = (log) => {
	const s = log.find((d) => d.op === 'text' && d.str === STAR);
	return s.x + (s.w + s.size) / 2;
};

test('with a short title the bar ends 12 px after the star, as it starts 12 px before the shuffle glyph', () => {
	const env = toBar(loadPlinth({ track: TRACK }));
	const log = env.paint();
	assert.ok(titleText(log, (s) => s === TRACK.title), 'title whole');
	assert.equal(env.panel.Width - starInkRight(log), 12);
	assert.equal(env.panel.Height, 32);
	assert.ok(lockedAt(env), 'size locked');
});

test('a new track refits the bar to its title, keeping the left edge', () => {
	const env = toBar(loadPlinth({ track: TRACK }));
	const [x, y, w] = [env.win.X, env.win.Y, env.panel.Width];
	env.play({ ...TRACK, title: 'Strobe (Extended Mix)' });
	const log = env.paint();
	assert.ok(env.panel.Width > w, 'wider for the longer title');
	assert.equal(env.panel.Width - starInkRight(log), 12);
	assert.deepEqual([env.win.X, env.win.Y, env.panel.Height], [x, y, 32]);
	assert.ok(lockedAt(env), 'size locked');
});

test('"Nothing playing" sizes the bar like a title: the text, then 12 px', () => {
	const env = toBar(loadPlinth());
	const text = titleText(env.paint(), (s) => s === 'Nothing playing');
	assert.ok(text, 'drawn');
	assert.equal(env.panel.Width - (env.L.title.x + Math.ceil(textWidth(text.str, text.size))), 12);
});

test('the mini and the full window keep their size when the track changes', () => {
	const env = loadPlinth({ track: TRACK });
	const full = panelSize(env);
	env.play(LONG);
	assert.deepEqual(panelSize(env), full, 'full window');
	env.click('mini');
	env.play(TRACK);
	assert.deepEqual(panelSize(env), [459, 139], 'mini');
});

// ---- a title too long for the mini or the bar scrolls ---------------------------------------
const NOCLIP = 0x100, END_ELLIPSIS = 0x8000; // DrawText flags
const HOLD = 2000; // ms a scrolling title rests at its start
const STRIPS = { mini: (env) => { env.click('mini'); return env; }, bar: toBar };

// Every copy of the title in a paint, left to right. A scrolling title is drawn twice while its start comes round.
const titlesIn = (log, { title }) => log.filter((d) => d.op === 'text' && d.str === title).sort((a, b) => a.x - b.x);
// How far left of its slot the title has moved.
const offsetOf = (env, track) => {
	const [title] = titlesIn(env.paint(), track);
	assert.ok(title, 'title drawn whole');
	return env.L.title.x - title.x;
};
// A strip showing track, its title at the very start of its hold.
const freshStrip = (mode, track) => {
	const env = STRIPS[mode](loadPlinth({ track: TRACK }));
	env.play(track, 0);
	return env;
};

for (const mode of ['mini', 'bar']) {
	test(`${mode}: a title too long holds at its start, moves left at a steady pace, and comes round to hold again`, () => {
		const env = freshStrip(mode, LONG);
		const width = Math.ceil(textWidth(LONG.title, 15));
		assert.equal(offsetOf(env, LONG), 0, 'at its start');
		env.clock.advance(HOLD);
		assert.equal(offsetOf(env, LONG), 0, 'held');
		env.clock.advance(1000);
		const pace = offsetOf(env, LONG);
		assert.ok(pace > 0, 'moving left');
		env.clock.advance(1000);
		assert.equal(offsetOf(env, LONG), pace * 2, 'as far again in the next second');

		// Run on until the start is back where it began: past the title's own width, so there is a gap.
		let ms = 2000;
		while (titlesIn(env.paint(), LONG).length < 2 && ms < 120000) { env.clock.advance(100); ms += 100; }
		const [out, back] = titlesIn(env.paint(), LONG);
		assert.ok(back && back.x > out.x + width, 'the start follows the end after a gap');
		const left = back.x - env.L.title.x;
		env.clock.advance(Math.ceil((left / pace) * 1000) + 100);
		assert.equal(offsetOf(env, LONG), 0, 'back at its start');
		env.clock.advance(HOLD - 200);
		assert.equal(offsetOf(env, LONG), 0, 'and holding again');
	});

	test(`${mode}: a scrolling title is cut at the star with no "...", and the star stays put`, () => {
		const env = freshStrip(mode, LONG);
		env.paint();
		const { fav, title: slot } = env.L;
		assert.equal(fav.x + fav.w, slot.x + slot.w, 'star at the right end');
		for (let ms = 0; ms < 60000; ms += 700) {
			const copies = titlesIn(env.paint(), LONG);
			assert.ok(copies.length > 0, `title drawn at ${ms}`);
			for (const t of copies) {
				assert.equal(t.x + t.w, fav.x, `cut at the star at ${ms}`);
				assert.equal(t.flags & (END_ELLIPSIS | NOCLIP), 0, 'clipped to its rect, no "..."');
			}
			assert.deepEqual(env.L.fav, fav, `star still at ${ms}`);
			env.clock.advance(700);
		}
	});

	test(`${mode}: what slides out of the title's slot is covered before anything else is drawn there`, () => {
		const env = freshStrip(mode, LONG);
		env.clock.advance(HOLD + 5000);
		const log = env.paint();
		const slot = env.L.title;
		const lastTitle = log.lastIndexOf(titlesIn(log, LONG).at(-1));
		const cover = log.findIndex((d, i) => i > lastTitle && d.op === 'rect' && d.x <= 0 && d.x + d.w === slot.x && d.y <= slot.y && d.y + d.h >= slot.y + slot.h);
		assert.ok(cover > 0, 'the space left of the slot is filled over the title');
		const others = log.map((d, i) => ({ ...d, i })).filter((d) => d.i > 0 && d.i !== cover && d.str !== LONG.title
			&& d.x < slot.x && d.y < slot.y + slot.h && d.y + d.h > slot.y);
		assert.ok(others.length > 0, 'the art or the controls are there');
		for (const d of others) assert.ok(d.i > cover, `${d.op} ${d.str || ''} at ${d.x},${d.y} drawn after the cover`);
	});

	test(`${mode}: only the title's slot is repainted as it moves, and nothing while it holds`, () => {
		const env = freshStrip(mode, LONG);
		assert.equal(offsetOf(env, LONG), 0);
		env.repaints.length = 0;
		env.clock.advance(HOLD);
		assert.equal(env.repaints.length, 0, 'still while holding');
		env.clock.advance(1000);
		const { title: slot, fav } = env.L;
		assert.ok(env.repaints.length >= offsetOf(env, LONG), 'a repaint for each pixel');
		for (const r of env.repaints) assert.deepEqual(r, { x: slot.x, y: slot.y, w: fav.x - slot.x, h: slot.h });
	});

	test(`${mode}: a title that fits is drawn as before and runs no timer`, () => {
		const env = freshStrip(mode, TRACK);
		assert.equal(env.clock.running, 0);
		const [title] = titlesIn(env.paint(), TRACK);
		env.clock.advance(HOLD + 5000);
		assert.deepEqual(titlesIn(env.paint(), TRACK), [title]);
		assert.equal(env.L.fav.x, title.x + title.w, 'star right after the text');
	});

	test(`${mode}: a new title starts from its beginning, but a tag refresh with the same title doesn't restart it`, () => {
		const env = freshStrip(mode, LONG);
		env.clock.advance(HOLD + 3000);
		const moved = offsetOf(env, LONG);
		assert.ok(moved > 0);
		env.call('on_metadb_changed', { Find: () => 0 }, true);
		assert.equal(offsetOf(env, LONG), moved, 'where it was');
		const next = { ...TRACK, title: `${LONG.title} (Reprise)` };
		env.play(next, 0);
		assert.equal(offsetOf(env, next), 0, 'the new title at its start');
		env.clock.advance(HOLD);
		assert.equal(offsetOf(env, next), 0, 'with its full hold');
		assert.equal(env.clock.running, 1, 'one timer, not one per title');
		env.play(TRACK, 0);
		assert.equal(env.clock.running, 0, 'and none once a title fits');
	});
}

test('going from the mini to the bar starts the title over, and the full window stops it and cuts with "..."', () => {
	const wide = { ...TRACK, title: LONG.title.repeat(3) }; // too long for the full window as well
	const env = freshStrip('mini', wide);
	env.clock.advance(HOLD + 3000);
	assert.ok(offsetOf(env, wide) > 0);
	env.click('mini', 0);
	assert.equal(env.state.bar, true);
	assert.equal(offsetOf(env, wide), 0, 'at its start in the bar');
	env.clock.advance(HOLD + 3000);
	assert.ok(offsetOf(env, wide) > 0);
	env.click('mini', 0);
	assert.equal(env.state.mini, false);
	assert.equal(env.clock.running, 0, 'no timer left');
	const log = env.paint();
	assert.equal(titlesIn(log, wide).length, 0);
	assert.ok(titleText(log, (s) => s.endsWith('...') && wide.title.startsWith(s.slice(0, -3))), 'cut with "..."');
});

test('a title is scrolling from the start when foobar2000 reopens as the bar', () => {
	const first = toBar(loadPlinth({ track: LONG }));
	const { X: x, Y: y, Width: w, Height: h } = first.win;
	const env = loadPlinth({ track: LONG, props: { ...first.props }, rect: { x, y, w, h } });
	env.clock.advance(HOLD + 5000);
	assert.ok(offsetOf(env, LONG) > 0);
});
