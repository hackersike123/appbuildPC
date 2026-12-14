part of '../main.dart';

class Product {
  const Product(
    this.name,
    this.price,
    this.detail, {
    this.used = false,
    this.hasPrice = true,
    this.priceEstimate = false,
    this.id = '',
    this.type = '',
    this.powerW = 0,
    this.priceSource = 'missing',
    this.retailReferenceSummary,
  });
  final String name;
  final String price;
  final String detail;
  final bool used;
  final bool hasPrice;
  final bool priceEstimate;
  final String id;
  final String type;
  final int powerW;
  final String priceSource;
  final String? retailReferenceSummary;
}
