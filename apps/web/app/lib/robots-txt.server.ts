export function parseRobotsGroups(robotsText: string) {
  const groups = new Map<string, { allow: string[]; disallow: string[] }>();
  let currentAgents: string[] = [];
  let groupHasRules = false;

  for (const rawLine of robotsText.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const directive = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (directive === "user-agent") {
      const agent = value.toLowerCase();
      if (!agent) continue;
      if (groupHasRules) {
        currentAgents = [];
        groupHasRules = false;
      }
      currentAgents.push(agent);
      if (!groups.has(agent)) groups.set(agent, { allow: [], disallow: [] });
    } else if (directive === "allow" || directive === "disallow") {
      groupHasRules = true;
      for (const agent of currentAgents) groups.get(agent)?.[directive].push(value);
    }
  }

  return groups;
}
