Here's a comprehensive README suitable for the demo repository.

# SocialCalc + Meshkit + Filecoin

A demonstration of integrating **SocialCalc** on the **Sugarizer** platform with **@ipfs-meshkit/meshkit**, enabling decentralized, content-addressed storage using IPFS and Filecoin-backed object storage.

## Overview

This project demonstrates how collaborative spreadsheets can be stored and synchronized using decentralized storage while maintaining a familiar user experience.

Instead of storing spreadsheet documents on a centralized server, SocialCalc uses **Meshkit** to upload spreadsheet data as **content-addressed objects**. Every spreadsheet is identified by its **Content Identifier (CID)**, making the stored data portable, verifiable, and independent of any single storage provider.

The same application can seamlessly work with:

* Kubo/IPFS
* fil.one
* Lighthouse
* Filebase
* 4EVERLAND
* Akave
* Any future S3-compatible Filecoin storage provider

without changing application logic.

---

# Motivation

Educational applications increasingly require:

* reliable cloud backup
* synchronization across devices
* offline-first workflows
* vendor independence
* long-term preservation

Traditional cloud storage tightly couples applications to a single storage provider.

Meshkit provides a unified abstraction that enables applications to use decentralized storage while preserving a simple developer experience.

---

# What is Meshkit?

Meshkit is an open-source TypeScript SDK that provides one API for decentralized storage.

```typescript
upload()
retrieve()
list()
pin()
listPins()
```

The same API works across:

* IPFS (Kubo)
* Filecoin-native S3 object stores
* Any S3-compatible backend

Developers no longer need provider-specific SDKs.

---

# Why SocialCalc?

SocialCalc is one of the earliest collaborative spreadsheet applications and continues to power educational deployments through Sugarizer.

This integration demonstrates that even mature applications can adopt decentralized storage with very few code changes.

---

# Architecture

```
                SocialCalc
                     │
                     │
               @ipfs-meshkit/meshkit
          ┌──────────┴──────────┐
          │                     │
     Kubo / IPFS         S3-compatible Storage
                              │
     ┌────────────────────────┴─────────────────────┐
     │                                              │
  fil.one     Lighthouse     Filebase     4EVERLAND
```

The application never communicates directly with provider-specific SDKs.

Everything goes through Meshkit.

---

# Features

* Content-addressed spreadsheet storage
* Upload spreadsheets using CIDs
* Restore spreadsheets from storage
* Provider-independent storage layer
* Browser compatible
* Mobile compatible
* Works without an IPFS daemon
* Cross-provider portability

---

# How It Works

## Upload

When a spreadsheet is saved:

1. Spreadsheet JSON is serialized.
2. Meshkit computes a CID locally.
3. The CID becomes the object key.
4. The object is uploaded to Filecoin-backed storage.

No IPFS daemon is required.

---

## Retrieve

To restore:

1. Provide the CID.
2. Meshkit downloads the object.
3. Spreadsheet JSON is reconstructed.
4. SocialCalc loads the spreadsheet.

---

## Listing

Meshkit supports discovering stored spreadsheets directly from the bucket.

```typescript
const files = await client.list();

files.forEach(file => {
    console.log(file.cid);
});
```

Returns

```typescript
[
  {
    cid,
    size,
    uploadedAt
  }
]
```

No manifest file is required.

---

# Why Content Addressing?

Unlike filename-based storage,

```
budget.xlsx
```

Meshkit stores content as

```
bafkreigh...
```

Benefits include:

* immutable data
* integrity verification
* deduplication
* reproducibility
* provider independence

---

# Why Filecoin?

Filecoin provides decentralized storage infrastructure while exposing familiar S3-compatible APIs.

Meshkit combines:

* Filecoin storage
* IPFS content addressing
* Standard S3 interfaces

allowing developers to build decentralized applications without changing their existing development workflow.

---

# Benefits

For developers

* One SDK
* One API
* Multiple storage providers

For users

* Own your data
* Portable backups
* Cross-device synchronization
* Long-term storage

For educational deployments

* Reduced infrastructure costs
* No vendor lock-in
* Decentralized preservation

---

# Technologies

* TypeScript
* Meshkit
* IPFS
* Filecoin
* multiformats
* CIDv1
* SHA-256
* AWS Signature V4
* Sugarizer
* SocialCalc

---

# Demo

This repository demonstrates:

* Uploading spreadsheets
* Computing content identifiers
* Restoring spreadsheets
* Cross-provider compatibility
* Browser-first decentralized storage

---

# Meshkit

GitHub

[https://github.com/IPFS-Meshkit/meshkit](https://github.com/IPFS-Meshkit/meshkit)

npm

[https://www.npmjs.com/package/@ipfs-meshkit/meshkit](https://www.npmjs.com/package/@ipfs-meshkit/meshkit)

---

# Learn More

IPFS

[https://ipfs.tech](https://ipfs.tech)

Filecoin

[https://filecoin.io](https://filecoin.io)

Sugarizer

[https://sugarizer.org](https://sugarizer.org)

SocialCalc

[https://github.com/DanBricklin/socialcalc](https://github.com/DanBricklin/socialcalc)

---

# License

MIT

---

## Acknowledgements

This project builds upon the excellent work of the **Sugar Labs**, **Sugarizer**, **SocialCalc**, **IPFS**, and **Filecoin** communities. Meshkit aims to make decentralized storage accessible to developers by providing a unified interface that bridges IPFS and Filecoin-backed object storage for web, mobile, and server applications.
