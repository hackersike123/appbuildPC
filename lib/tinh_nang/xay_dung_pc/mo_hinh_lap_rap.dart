part of '../../main.dart';

class PCAssemblyPreview extends StatefulWidget {
  const PCAssemblyPreview({super.key, required this.installedTypes});

  final Set<String> installedTypes;

  @override
  State<PCAssemblyPreview> createState() => _PCAssemblyPreviewState();
}

class _PCAssemblyPreviewState extends State<PCAssemblyPreview> {
  double rotation = 0;

  @override
  Widget build(BuildContext context) => CardBox(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'MÔ HÌNH LẮP RÁP 3D',
          style: TextStyle(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 4),
        const Text(
          'Kéo ngang để xoay • linh kiện sáng lên khi được thêm.',
          style: TextStyle(color: muted, fontSize: 11),
        ),
        const SizedBox(height: 10),
        SizedBox(
          height: 210,
          width: double.infinity,
          child: GestureDetector(
            onHorizontalDragUpdate: (details) => setState(() {
              rotation = (rotation + details.delta.dx * .012) % (2 * math.pi);
            }),
            child: TweenAnimationBuilder<double>(
              tween: Tween<double>(
                begin: 0,
                end: widget.installedTypes.length / 8,
              ),
              duration: const Duration(milliseconds: 650),
              curve: Curves.easeOutCubic,
              builder: (context, progress, _) => CustomPaint(
                painter: _PcAssemblyPainter(
                  widget.installedTypes,
                  progress,
                  rotation,
                ),
                child: const SizedBox.expand(),
              ),
            ),
          ),
        ),
        Align(
          alignment: Alignment.centerRight,
          child: Text(
            '${widget.installedTypes.length}/8 đã lắp',
            style: const TextStyle(color: mint, fontSize: 11),
          ),
        ),
      ],
    ),
  );
}

class _PcAssemblyPainter extends CustomPainter {
  const _PcAssemblyPainter(this.installedTypes, this.progress, this.rotation);

  final Set<String> installedTypes;
  final double progress;
  final double rotation;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.save();
    canvas.scale(size.width / 360, size.height / 210);
    canvas.translate(180, 105);
    canvas.scale(math.cos(rotation).abs().clamp(.72, 1.0), 1);
    canvas.rotate(math.sin(rotation) * .018);
    canvas.translate(-180, -105);

    final ambient = Paint()
      ..shader = const RadialGradient(
        colors: [Color(0x3527d8b4), Color(0x0027d8b4)],
      ).createShader(const Rect.fromLTWH(62, 20, 250, 190));
    canvas.drawOval(const Rect.fromLTWH(62, 20, 250, 190), ambient);
    canvas.drawOval(
      const Rect.fromLTWH(72, 174, 244, 25),
      Paint()
        ..shader = const RadialGradient(
          colors: [Color(0x99000000), Color(0x00000000)],
        ).createShader(const Rect.fromLTWH(72, 174, 244, 25)),
    );

    final shell = Path()
      ..moveTo(70, 35)
      ..lineTo(245, 35)
      ..lineTo(300, 65)
      ..lineTo(300, 174)
      ..lineTo(120, 174)
      ..lineTo(70, 146)
      ..close();
    canvas.drawShadow(shell, Colors.black.withValues(alpha: .72), 12, true);
    _gradientPath(canvas, shell, const [
      Color(0xff344354),
      Color(0xff141b24),
      Color(0xff0a0f15),
    ]);

    final top = Path()
      ..moveTo(70, 35)
      ..lineTo(245, 35)
      ..lineTo(300, 65)
      ..lineTo(120, 65)
      ..close();
    _gradientPath(canvas, top, const [Color(0xff526171), Color(0xff202a35)]);
    canvas.drawPath(
      top,
      Paint()
        ..color = Colors.white.withValues(alpha: .12)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );

    final front = Path()
      ..moveTo(70, 35)
      ..lineTo(120, 65)
      ..lineTo(120, 174)
      ..lineTo(70, 146)
      ..close();
    _gradientPath(canvas, front, const [Color(0xff303c49), Color(0xff111821)]);
    final frontInset = Path()
      ..moveTo(77, 48)
      ..lineTo(112, 69)
      ..lineTo(112, 164)
      ..lineTo(77, 144)
      ..close();
    _gradientPath(canvas, frontInset, const [
      Color(0xff10161e),
      Color(0xff070b10),
    ]);

    final glass = Path()
      ..moveTo(123, 68)
      ..lineTo(293, 68)
      ..lineTo(293, 168)
      ..lineTo(123, 168)
      ..close();
    _gradientPath(canvas, glass, const [
      Color(0xff16212b),
      Color(0xff0d141d),
      Color(0xff090e15),
    ]);

    final motherboard = Path()
      ..moveTo(139, 78)
      ..lineTo(246, 78)
      ..lineTo(278, 96)
      ..lineTo(170, 96)
      ..close();
    _gradientPath(
      canvas,
      motherboard,
      installedTypes.contains('MAINBOARD')
          ? const [Color(0xff326b59), Color(0xff17382f)]
          : const [Color(0xff252d35), Color(0xff151b22)],
    );
    final boardEdge = Paint()
      ..color = installedTypes.contains('MAINBOARD')
          ? const Color(0xff6bbca0).withValues(alpha: .72)
          : stroke.withValues(alpha: .55)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    canvas.drawPath(motherboard, boardEdge);

    final trace = Paint()
      ..color = const Color(0xff82d9ba).withValues(alpha: .35)
      ..style = PaintingStyle.stroke
      ..strokeWidth = .8;
    final traces = Path()
      ..moveTo(151, 86)
      ..lineTo(165, 86)
      ..lineTo(173, 91)
      ..lineTo(188, 91)
      ..moveTo(210, 82)
      ..lineTo(222, 82)
      ..lineTo(230, 87)
      ..lineTo(257, 87)
      ..moveTo(179, 95)
      ..lineTo(179, 102)
      ..lineTo(198, 102);
    canvas.drawPath(traces, trace);

    // Rear exhaust fan and board details sit behind the graphics card.
    _drawFan(
      canvas,
      const Offset(276, 84),
      10,
      const Color(0xff5bc7dc),
      lit: installedTypes.contains('CASE'),
    );
    for (var i = 0; i < 4; i++) {
      final x = 239.0 + i * 6;
      final vrm = RRect.fromRectAndRadius(
        Rect.fromLTWH(x, 74, 3.8, 12),
        const Radius.circular(1),
      );
      canvas.drawRRect(vrm, Paint()..color = const Color(0xffa8b5bd));
      canvas.drawRRect(
        vrm,
        Paint()
          ..color = Colors.white.withValues(alpha: .28)
          ..style = PaintingStyle.stroke
          ..strokeWidth = .6,
      );
    }

    final cpuSocket = RRect.fromRectAndRadius(
      const Rect.fromLTWH(169, 80, 23, 17),
      const Radius.circular(2),
    );
    canvas.drawRRect(
      cpuSocket,
      Paint()
        ..shader = const LinearGradient(
          colors: [Color(0xffc2ccd0), Color(0xff687984)],
        ).createShader(const Rect.fromLTWH(169, 80, 23, 17)),
    );
    canvas.drawRRect(
      cpuSocket,
      Paint()
        ..color = installedTypes.contains('CPU') ? mint : stroke
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        const Rect.fromLTWH(173, 83, 15, 11),
        const Radius.circular(1.5),
      ),
      Paint()..color = const Color(0xffd9e3e2),
    );
    _drawLabel(canvas, 'CPU', 175, 85, color: const Color(0xff253441));

    for (var i = 0; i < 2; i++) {
      final x = 203.0 + i * 10;
      final stick = Path()
        ..moveTo(x, 77)
        ..lineTo(x + 5, 77)
        ..lineTo(x + 16, 83)
        ..lineTo(x + 11, 83)
        ..close();
      _gradientPath(
        canvas,
        stick,
        installedTypes.contains('RAM')
            ? const [Color(0xff98b7e5), Color(0xff384c6c)]
            : const [Color(0xff46515b), Color(0xff252d35)],
      );
      canvas.drawPath(
        stick,
        Paint()
          ..color = Colors.white.withValues(alpha: .35)
          ..style = PaintingStyle.stroke
          ..strokeWidth = .7,
      );
    }

    final coolerInstalled = installedTypes.contains('TẢN NHIỆT');
    final radiator = RRect.fromRectAndRadius(
      const Rect.fromLTWH(135, 91, 28, 45),
      const Radius.circular(3),
    );
    canvas.drawRRect(radiator, Paint()..color = const Color(0xff18212a));
    for (var i = 0; i < 6; i++) {
      final y = 96.0 + i * 6.2;
      canvas.drawLine(
        Offset(138, y),
        Offset(160, y),
        Paint()
          ..color = Colors.white.withValues(alpha: .16)
          ..strokeWidth = .8,
      );
    }
    _drawFan(
      canvas,
      const Offset(149, 113),
      11,
      const Color(0xff58d9bd),
      lit: coolerInstalled,
    );
    final coolant = Paint()
      ..color = const Color(0xff5bdac1).withValues(alpha: .8)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    final tubes = Path()
      ..moveTo(161, 98)
      ..cubicTo(173, 96, 168, 88, 183, 88)
      ..moveTo(161, 126)
      ..cubicTo(171, 132, 175, 103, 185, 96);
    canvas.drawPath(tubes, coolant);

    final m2Drive = Path()
      ..moveTo(190, 99)
      ..lineTo(242, 99)
      ..lineTo(259, 108)
      ..lineTo(207, 108)
      ..close();
    _gradientPath(
      canvas,
      m2Drive,
      installedTypes.contains('SSD')
          ? const [Color(0xff7292a8), Color(0xff263b4b)]
          : const [Color(0xff303943), Color(0xff171d24)],
    );
    canvas.drawPath(
      m2Drive,
      Paint()
        ..color = installedTypes.contains('SSD') ? mint : stroke
        ..style = PaintingStyle.stroke
        ..strokeWidth = .8,
    );
    for (var i = 0; i < 3; i++) {
      final chip = RRect.fromRectAndRadius(
        Rect.fromLTWH(199 + i * 12, 101, 7, 4),
        const Radius.circular(.6),
      );
      canvas.drawRRect(chip, Paint()..color = const Color(0xff111821));
      canvas.drawRRect(
        chip,
        Paint()
          ..color = Colors.white.withValues(alpha: .3)
          ..style = PaintingStyle.stroke
          ..strokeWidth = .45,
      );
    }
    _drawLabel(canvas, 'M.2 SSD', 228, 101, fontSize: 4.5);

    final gpu = Path()
      ..moveTo(158, 111)
      ..lineTo(254, 111)
      ..lineTo(281, 126)
      ..lineTo(281, 143)
      ..lineTo(184, 143)
      ..lineTo(158, 128)
      ..close();
    _gradientPath(
      canvas,
      gpu,
      installedTypes.contains('GPU')
          ? const [Color(0xff475665), Color(0xff202a35), Color(0xff10161e)]
          : const [Color(0xff303943), Color(0xff171d24)],
    );
    canvas.drawPath(
      gpu,
      Paint()
        ..color = installedTypes.contains('GPU') ? mint : stroke
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
    final gpuFace = Path()
      ..moveTo(158, 128)
      ..lineTo(281, 143)
      ..lineTo(281, 149)
      ..lineTo(183, 149)
      ..lineTo(158, 135)
      ..close();
    _gradientPath(canvas, gpuFace, const [
      Color(0xff202b35),
      Color(0xff0c1218),
    ]);
    for (final center in const [
      Offset(184, 124),
      Offset(215, 128),
      Offset(246, 132),
    ]) {
      _drawFan(
        canvas,
        center,
        8.2,
        const Color(0xff57c5df),
        lit: installedTypes.contains('GPU'),
      );
    }
    _drawLabel(
      canvas,
      'RTX',
      263,
      143,
      color: Colors.white.withValues(alpha: .78),
    );

    final psuShroud = Path()
      ..moveTo(130, 151)
      ..lineTo(263, 151)
      ..lineTo(294, 168)
      ..lineTo(160, 168)
      ..close();
    _gradientPath(
      canvas,
      psuShroud,
      installedTypes.contains('PSU')
          ? const [Color(0xff434f5b), Color(0xff1d2630)]
          : const [Color(0xff28313a), Color(0xff151b22)],
    );
    for (var i = 0; i < 6; i++) {
      final x = 192.0 + i * 8;
      canvas.drawLine(
        Offset(x, 157),
        Offset(x + 12, 164),
        Paint()
          ..color = Colors.white.withValues(alpha: .22)
          ..strokeWidth = 1,
      );
    }
    _drawLabel(canvas, '650W', 256, 158, color: const Color(0xffbcc8d0));

    final cable = Paint()
      ..color = const Color(0xff080c11)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4;
    final cables = Path()
      ..moveTo(279, 126)
      ..cubicTo(290, 129, 286, 150, 277, 157)
      ..moveTo(272, 129)
      ..cubicTo(282, 137, 270, 148, 263, 154);
    canvas.drawPath(cables, cable);

    final glassReflection = Paint()
      ..color = Colors.white.withValues(alpha: .09)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3;
    canvas.drawLine(
      const Offset(137, 70),
      const Offset(200, 70),
      glassReflection,
    );
    canvas.drawLine(
      const Offset(287, 74),
      const Offset(287, 133),
      glassReflection,
    );
    final glassBorder = Paint()
      ..color = installedTypes.length == 8
          ? const Color(0xff78cdb4).withValues(alpha: .8)
          : const Color(0xff71808c).withValues(alpha: .65)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4;
    canvas.drawPath(glass, glassBorder);

    for (final center in const [
      Offset(95, 75),
      Offset(95, 108),
      Offset(95, 141),
    ]) {
      _drawFan(
        canvas,
        center,
        12.5,
        const Color(0xff56d9bd),
        lit: installedTypes.contains('CASE'),
      );
    }
    final frontSeam = Paint()
      ..color = Colors.white.withValues(alpha: .16)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    canvas.drawPath(front, frontSeam);

    final edge = Paint()
      ..color = Colors.white.withValues(alpha: .38)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2;
    canvas.drawPath(shell, edge);
    for (final screw in const [
      Offset(128, 70),
      Offset(285, 72),
      Offset(128, 165),
      Offset(285, 165),
    ]) {
      canvas.drawCircle(screw, 1.7, Paint()..color = const Color(0xffc2ced4));
      canvas.drawLine(
        Offset(screw.dx - 1, screw.dy),
        Offset(screw.dx + 1, screw.dy),
        Paint()
          ..color = const Color(0xff27313a)
          ..strokeWidth = .7,
      );
    }
    _drawLabel(
      canvas,
      '${(progress * 100).round()}%',
      307,
      39,
      color: mint,
      fontSize: 12,
    );
    canvas.restore();
  }

  void _gradientPath(Canvas canvas, Path path, List<Color> colors) {
    final bounds = path.getBounds();
    canvas.drawPath(
      path,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: colors,
        ).createShader(bounds),
    );
  }

  void _drawFan(
    Canvas canvas,
    Offset center,
    double radius,
    Color accent, {
    required bool lit,
  }) {
    final glowRect = Rect.fromCircle(center: center, radius: radius + 3);
    if (lit) {
      canvas.drawCircle(
        center,
        radius + 2,
        Paint()
          ..color = accent.withValues(alpha: .18)
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      );
    }
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..shader = const RadialGradient(
          colors: [Color(0xff354554), Color(0xff0b1016)],
        ).createShader(glowRect),
    );
    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..color = accent.withValues(alpha: lit ? .9 : .28)
        ..style = PaintingStyle.stroke
        ..strokeWidth = radius > 10 ? 1.8 : 1.1,
    );
    canvas.save();
    canvas.translate(center.dx, center.dy);
    for (var blade = 0; blade < 7; blade++) {
      canvas.save();
      canvas.rotate(blade * math.pi * 2 / 7);
      final shape = Path()
        ..moveTo(-1, -1)
        ..quadraticBezierTo(
          radius * .12,
          -radius * .48,
          radius * .72,
          -radius * .5,
        )
        ..quadraticBezierTo(radius * .58, -radius * .18, 1, 2)
        ..close();
      canvas.drawPath(
        shape,
        Paint()
          ..color = const Color(0xffb4c4ce).withValues(alpha: lit ? .48 : .2),
      );
      canvas.restore();
    }
    canvas.drawCircle(
      Offset.zero,
      radius * .23,
      Paint()
        ..shader =
            const RadialGradient(colors: [Color(0xffd0d9dd), Color(0xff414c56)])
                .createShader(
                  Rect.fromCircle(center: Offset.zero, radius: radius * .23),
                ),
    );
    canvas.drawCircle(
      Offset.zero,
      radius * .23,
      Paint()
        ..color = Colors.white.withValues(alpha: .3)
        ..style = PaintingStyle.stroke
        ..strokeWidth = .7,
    );
    canvas.restore();
  }

  void _drawLabel(
    Canvas canvas,
    String text,
    double x,
    double y, {
    Color color = Colors.white,
    double fontSize = 6,
  }) {
    final label = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          color: color,
          fontSize: fontSize,
          fontWeight: FontWeight.w700,
          letterSpacing: .3,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    label.paint(canvas, Offset(x, y));
  }

  @override
  bool shouldRepaint(covariant _PcAssemblyPainter oldDelegate) =>
      oldDelegate.progress != progress ||
      oldDelegate.rotation != rotation ||
      !setEquals(oldDelegate.installedTypes, installedTypes);
}
