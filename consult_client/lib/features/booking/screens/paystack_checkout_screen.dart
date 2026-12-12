import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:webview_flutter/webview_flutter.dart';

import '../../../core/theme/app_colors.dart';
import '../services/payment_service.dart';

/// Hosts Paystack's hosted checkout. Pops once checkout finishes or is closed;
/// the caller must then verify the payment with the server, since a redirect
/// alone proves nothing.
class PaystackCheckoutScreen extends StatefulWidget {
  final PaymentSession session;
  const PaystackCheckoutScreen({super.key, required this.session});

  @override
  State<PaystackCheckoutScreen> createState() => _PaystackCheckoutScreenState();
}

class _PaystackCheckoutScreenState extends State<PaystackCheckoutScreen> {
  late final WebViewController _controller;
  bool _loading = true;
  bool _finished = false;

  bool _isFinishUrl(String url) =>
      url.startsWith(widget.session.callbackUrl) ||
      url.startsWith('https://standard.paystack.co/close') ||
      url.startsWith('https://checkout.paystack.com/close');

  void _finish() {
    if (_finished || !mounted) return;
    _finished = true;
    Navigator.of(context).pop();
  }

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) {
            if (_isFinishUrl(request.url)) {
              _finish();
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          onPageFinished: (_) {
            if (mounted) setState(() => _loading = false);
          },
        ),
      )
      ..loadRequest(Uri.parse(widget.session.authorizationUrl));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.colors.background,
      appBar: AppBar(
        title: const Text('Secure Payment'),
        leading: IconButton(
          icon: const Icon(CupertinoIcons.xmark),
          onPressed: _finish,
        ),
      ),
      body: Stack(
        children: [
          WebViewWidget(controller: _controller),
          if (_loading) const Center(child: CircularProgressIndicator()),
        ],
      ),
    );
  }
}
