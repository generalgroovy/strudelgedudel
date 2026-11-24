export async function openStudioTool(page, name) {
  const nav = page.locator(".app-header");
  const button = nav.getByRole("button", { name, exact: true });
  if (!await button.isVisible()) await nav.getByRole("button", { name: "More", exact: true }).click();
  await button.click();
}
