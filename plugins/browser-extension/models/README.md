# AskFirst v0.3.4 扩展权重说明

Git 仓库仅追踪源码、词表与配置，不追踪大二进制权重与 WASM 文件。

- 完整可加载副本（已内置权重与 WASM）：`runs/v3_extension_1221/extension/`
- 本机需单独放入的大文件：
  1. `models/router_int8.onnx`（来源：`runs/v3_train_1221/out_r1/M2/model.int8.onnx`）
  2. `models/runtime/ort-wasm-simd-threaded.wasm`（来源：`runs/audit_v21_1220/trial/extension/models/runtime/`）
