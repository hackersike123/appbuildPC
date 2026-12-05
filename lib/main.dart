// The screen-level async actions intentionally report through their active route.
// ignore_for_file: use_build_context_synchronously

import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:permission_handler/permission_handler.dart';

import 'api_client.dart';

part 'ung_dung/app_runtime.dart';
part 'mo_hinh/linh_kien.dart';
part 'ung_dung/app_root.dart';
part 'tinh_nang/tai_khoan/man_hinh_tai_khoan.dart';
part 'ung_dung/man_hinh_chinh.dart';
part 'tinh_nang/trang_chu/man_hinh_trang_chu.dart';
part 'tinh_nang/xay_dung_pc/man_hinh_xay_dung_pc.dart';
part 'tinh_nang/xay_dung_pc/mo_hinh_lap_rap.dart';
part 'tinh_nang/so_sanh_gia/so_sanh_gia.dart';
part 'tinh_nang/linh_kien/danh_sach_linh_kien.dart';
part 'tinh_nang/quet_linh_kien/quet_linh_kien.dart';
part 'tinh_nang/tuong_thich/bao_cao_tuong_thich.dart';
part 'tinh_nang/tu_van_ai/tu_van_ai.dart';
part 'tinh_nang/tai_khoan/ho_so_va_cau_hinh_da_luu.dart';
part 'tinh_nang/canh_bao_gia/quan_ly_canh_bao_va_mat_khau.dart';
part 'dung_chung/giao_dien_chung.dart';
