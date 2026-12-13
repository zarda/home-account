describe('the page a spec starts on', () => {
  it('holds no HTML reporter, which would grow the page by a node a spec', () => {
    expect(document.querySelector('.jasmine_html-reporter')).toBeNull();
  });

  it("scrolls its body, as the page did under jasmine's stylesheet", () => {
    expect(getComputedStyle(document.body).overflowY).toBe('scroll');
  });
});
