// The lines a run prints for each document, worked out from the data writeSprint returns for it.

const verb = (dry, done, would) => (dry ? would : done);

export function reviewLine(review, dry) {
  const { number, action } = review;
  if (action === "write") return `${verb(dry, "Wrote", "Would write")} review ${number}: ${review.items} items, ${review.donePoints} of ${review.points} points done.`;
  if (action === "keep") return `Kept review ${number} as it is: it already holds ${review.signs.join(" and ")}, so its meeting looks done.`;
  const word = action === "refresh" ? verb(dry, "Refreshed", "Would refresh") : "Checked";
  return `${word} review ${number}: ${review.changes.length ? review.changes.join("; ") : "no board changes"}${review.filled ? "; filled empty sections from this run" : ""}.`;
}

export function forecastLine(forecast, dry) {
  const { number, action } = forecast;
  if (action === "write") {
    return `${verb(dry, "Wrote", "Would write")} forecast ${number}: ${forecast.items} items, ${forecast.points} points, from ${forecast.from === "board" ? `Sprint ${number} on the board` : `Sprint ${number - 1}'s unfinished items`}.`;
  }
  if (action === "fill" || action === "keep") {
    return `${action === "fill" ? verb(dry, "Filled empty sections of", "Would fill empty sections of") : "Kept"} forecast ${number}: the board has nothing in Sprint ${number} yet, so its rows stay as they are.`;
  }
  const word = action === "refresh" ? verb(dry, "Refreshed", "Would refresh") : "Checked";
  return `${word} forecast ${number} against the board: ${forecast.changes.length ? forecast.changes.join("; ") : "no board changes"}${forecast.filled ? "; filled empty sections from this run" : ""}.`;
}
