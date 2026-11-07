import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';
import * as path from 'node:path';

/**
 * Static hosting for web-app/ — an S3 bucket (private; no public access,
 * no website-hosting mode) behind a CloudFront distribution reached via
 * Origin Access Control, so the bucket itself is never directly reachable.
 * The web app is a client-side SPA that talks to the same ApiStack HTTP
 * API the Android app uses (CORS is already wide open there — see
 * api-stack.ts's corsPreflight) and authenticates against the same
 * Cognito user pool via its own app client (auth-stack.ts's `WebClient`),
 * so this stack owns no backend logic of its own, just the bucket +
 * distribution + the deployment of web-app/dist's build output into it.
 *
 * errorResponses below send 403/404 (S3's responses for a path with no
 * matching object) back to index.html with a 200 — the standard SPA
 * fallback so client-side routing (react-router's BrowserRouter; see
 * web-app/src/App.tsx) handles a deep link like /todos/abc instead of
 * CloudFront/S3 404ing it directly.
 *
 * Expects web-app/dist to already exist (run `npm run build` in web-app/
 * first — see web-app/README.md) before `cdk synth`/`deploy`: `Source.asset`
 * below reads that directory at synth time, so a build that hasn't been
 * run yet fails CDK with a missing-asset error, not a mysteriously empty
 * bucket.
 */
export class WebHostingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const siteBucket = new s3.Bucket(this, 'SiteBucket', {
      // No websiteIndexDocument/publicReadAccess — CloudFront's OAC reads
      // the bucket as a private origin, never the public S3 website
      // endpoint. RETAIN (not the CDK default DESTROY) so a stack
      // teardown doesn't silently delete the built site along with it —
      // same convention as auth-stack.ts's UserPool removalPolicy.
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
    });

    const distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      defaultRootObject: 'index.html',
      defaultBehavior: {
        // S3Origin (not the newer S3BucketOrigin.withOriginAccessControl —
        // that OAC-based API isn't available at the aws-cdk-lib version
        // pinned in package.json) auto-creates an Origin Access Identity
        // and grants it read on siteBucket, so the bucket still isn't
        // directly reachable even though BLOCK_ALL above blocks public
        // access outright.
        origin: new origins.S3Origin(siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      errorResponses: [
        { httpStatus: 403, responseHttpStatus: 200, responsePagePath: '/index.html' },
        { httpStatus: 404, responseHttpStatus: 200, responsePagePath: '/index.html' },
      ],
    });

    new s3deploy.BucketDeployment(this, 'SiteDeployment', {
      sources: [s3deploy.Source.asset(path.join(__dirname, '../../../web-app/dist'))],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new cdk.CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
  }
}
