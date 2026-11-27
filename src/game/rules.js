(function (root) {
	const P = PoolPhysics;
	const group = (id) => (id < 8 ? 'low' : 'high');
	function shuffle(a) {
		for (let i = a.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1));
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a;
	}
	function rack(rule) {
		const balls = [P.ball(0, P.grid.headX, P.grid.centerY)],
			slots = [];
		// ±0.36 table units per axis. Spacing exceeds the maximum relative
		// displacement (2 * sqrt(2) * jitter), so randomized balls cannot overlap.
		const jitter = 0.36;
		const gap = P.T.radius * 2 + 1.05;
		if (rule === 8) {
			for (let row = 0; row < 5; row++)
				for (let col = 0; col <= row; col++)
					slots.push([
						P.grid.footX + (row * gap * Math.sqrt(3)) / 2,
						P.grid.centerY + (col - row / 2) * gap,
					]);
			const ids = Array(15).fill(null);
			ids[4] = 8;
			ids[10] = 1 + Math.floor(Math.random() * 7);
			ids[14] = 9 + Math.floor(Math.random() * 7);
			const rest = shuffle(
				Array.from({ length: 15 }, (_, i) => i + 1).filter((id) => !ids.includes(id)),
			);
			for (let i = 0; i < ids.length; i++) if (ids[i] === null) ids[i] = rest.pop();
			slots.forEach(([x, y], i) =>
				balls.push(
					P.ball(
						ids[i],
						x + (Math.random() * 2 - 1) * jitter,
						y + (Math.random() * 2 - 1) * jitter,
					),
				),
			);
		} else {
			for (let row = 0; row < 5; row++) {
				const count = 3 - Math.abs(row - 2);
				for (let col = 0; col < count; col++)
					slots.push([
						P.grid.footX + (row * gap * Math.sqrt(3)) / 2,
						P.grid.centerY + (col - (count - 1) / 2) * gap,
					]);
			}
			const ids = [1, null, null, null, 9, null, null, null, null],
				rest = shuffle([2, 3, 4, 5, 6, 7, 8]);
			slots.forEach(([x, y], i) =>
				balls.push(
					P.ball(
						ids[i] ?? rest.pop(),
						x + (Math.random() * 2 - 1) * jitter,
						y + (Math.random() * 2 - 1) * jitter,
					),
				),
			);
		}
		return balls;
	}
	function legal(state) {
		const live = state.balls.filter((b) => b.id && !b.sunk && b.kind !== 'hole')
			.flatMap((b) => b.ids || [b.id]);
		if (state.rule === 9) return live.length ? [Math.min(...live)] : [];
		const g = state.groups[state.turn];
		if (!g) {
			const objectBalls = live.filter((id) => id !== 8);
			return objectBalls.some((id) => group(id) === 'low') &&
				objectBalls.some((id) => group(id) === 'high') ? objectBalls : [8];
		}
		const own = live.filter((id) => id !== 8 && group(id) === g);
		return own.length ? own : [8];
	}
	function evaluate(before, balls, e) {
		const out = {
			foul: null,
			winner: null,
			turn: before.turn,
			groups: [...before.groups],
			respot: [],
			message: 'turn',
		};
		const legalIds = legal(before),
			scratch = balls[0].sunk;
		if (before.break && !e.pots.some((id) => id > 0) && e.breakRails.size < 4)
			out.foul = 'breakFoul';
		else if (scratch) out.foul = 'scratch';
		else if (e.first === null || !(Array.isArray(e.first)?e.first:[e.first]).some(id=>legalIds.includes(id))) out.foul = 'wrong';
		else if (!before.break && !e.pots.some((id) => id > 0) && !e.rail) out.foul = 'railFoul';
		if (before.rule === 8 && e.pots.includes(8)) {
			if (before.break) out.respot.push(8);
			else out.winner = !out.foul && legalIds.includes(8) ? before.turn : 1 - before.turn;
		}
		if (before.rule === 9 && e.pots.includes(9)) {
			if (out.foul) out.respot.push(9);
			else out.winner = before.turn;
		}
		if (before.rule === 8 && !before.break && !out.foul && !out.groups[before.turn]) {
			const first = e.pots.find((id) => id > 0 && id !== 8);
			if (first) {
				out.groups[before.turn] = group(first);
				out.groups[1 - before.turn] = group(first) === 'low' ? 'high' : 'low';
			}
		}
		const ownPot = e.pots.some(
			(id) =>
				id > 0 &&
				(before.rule === 9 || before.break || (id !== 8 && group(id) === out.groups[before.turn])),
		);
		if (out.foul || !ownPot) out.turn = 1 - before.turn;
		if (before.mode === 'practice') out.turn = before.turn;
		out.message = out.foul || 'turn';
		return out;
	}
	root.PoolRules = { rack, legal, evaluate, group };
})(globalThis);
