// Two-way sync with a three-way compare.
//
// For every field there are three values: what the plan says, what the board says, and what they
// both said after the last sync (the "base"). The base is what tells you WHO changed something.
//
//   state = { base, plan, board }, each one { taskId: { owner, due, status } }

export const FIELDS = ['owner', 'due', 'status'];

/** What happened to one field since the last sync. */
export function compareField(base, plan, board) {
  if (plan === board) return plan === base ? 'same' : 'agree'; // both made the same edit
  if (board === base) return 'toBoard';                        // only the plan changed
  if (plan === base) return 'toPlan';                          // only the board changed
  return 'conflict';                                           // both changed, differently
}

/** Every field that differs from the last sync, in task order. */
export function compare({ base, plan, board }) {
  const changes = [];
  for (const id of Object.keys(base)) {
    for (const field of FIELDS) {
      const was = base[id][field], p = plan[id][field], b = board[id][field];
      const kind = compareField(was, p, b);
      if (kind !== 'same') changes.push({ id, field, kind, was, plan: p, board: b });
    }
  }
  return changes;
}

function write(state, id, field, value) {
  const next = {};
  for (const side of ['base', 'plan', 'board']) {
    next[side] = { ...state[side], [id]: { ...state[side][id], [field]: value } };
  }
  return next;
}

/** Apply every safe change. Conflicts are left exactly as they are, on both sides and in the base,
    so they come up again on the next sync until someone settles them. */
export function sync(state) {
  const changes = compare(state);
  let next = state;
  for (const c of changes) {
    if (c.kind === 'conflict') continue;
    next = write(next, c.id, c.field, c.kind === 'toPlan' ? c.board : c.plan);
  }
  return { state: next, changes };
}

/** A person picked a side ('plan' or 'board') for one field. */
export function resolve(state, id, field, side) {
  return write(state, id, field, state[side][id][field]);
}
