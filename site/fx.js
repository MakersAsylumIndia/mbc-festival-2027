/* Button feedback, shared by the forms, tickets, stall and feedback pages.
   MBCFx.spark(btn)  it worked: the button pops and tiny sparks fly out in an ellipse around it
   MBCFx.shake(btn)  it didn't (a field left empty, the server said no): the button shakes
   Both return how long the animation takes (ms), so a page can wait before moving on.
   People who ask their device for less motion get neither, and nothing waits (0). */
(function () {
  var COLORS = ['#FFD60A', '#FF8A00', '#FF3B3B', '#9B5CFF'];   /* the yellow, orange, red and purple neons */
  function still() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function can(btn) { return !!(btn && btn.animate && btn.getBoundingClientRect && !still()); }

  function spark(btn) {
    if (!can(btn)) return 0;
    var r = btn.getBoundingClientRect();
    if (!r.width) return 0;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2, N = 18, T = 620;
    var layer = document.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:9999';
    document.body.appendChild(layer);
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    for (var i = 0; i < N; i++) {
      var a = (i / N) * 2 * Math.PI + (Math.random() - 0.5) * 0.2,
        cos = Math.cos(a), sin = Math.sin(a),
        x0 = cx + cos * (r.width / 2 + 2), y0 = cy + sin * (r.height / 2 + 2),          /* on the button's edge… */
        gap = 12 + Math.random() * 10,
        x1 = cx + cos * (r.width / 2 + gap + 8), y1 = cy + sin * (r.height / 2 + gap);  /* …out onto a wider ellipse */
      var s = document.createElement('i'), len = 9 + Math.round(Math.random() * 5);
      s.style.cssText = 'position:absolute;left:0;top:0;width:' + len + 'px;height:3px;border-radius:2px;background:' + COLORS[i % COLORS.length];
      var turn = 'rotate(' + Math.atan2(y1 - y0, x1 - x0) + 'rad)';
      s.animate([
        { transform: 'translate(' + x0 + 'px,' + y0 + 'px) ' + turn + ' scaleX(.4)', opacity: 1 },
        { transform: 'translate(' + x1 + 'px,' + y1 + 'px) ' + turn + ' scaleX(1)', opacity: 1, offset: 0.55 },
        { transform: 'translate(' + (x1 + cos * 4) + 'px,' + (y1 + sin * 4) + 'px) ' + turn + ' scaleX(.2)', opacity: 0 }
      ], { duration: T, easing: 'cubic-bezier(.2,.7,.3,1)', delay: Math.random() * 60, fill: 'forwards' });
      layer.appendChild(s);
    }
    setTimeout(function () { layer.remove(); }, T + 120);
    return T;
  }

  function shake(btn) {
    if (!can(btn)) return 0;
    var T = 420;
    btn.animate([0, -7, 7, -5, 5, -3, 3, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), { duration: T, easing: 'ease-in-out' });
    return T;
  }

  window.MBCFx = { spark: spark, shake: shake };
})();
