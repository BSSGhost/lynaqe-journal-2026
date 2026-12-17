function test() {
  const a = { readMinutes: 3 };
  return `${a.readMinutes||3}·3`;
}