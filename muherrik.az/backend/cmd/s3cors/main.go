// s3cors shows (default) or merges the bucket CORS rule needed for browser photo uploads.
//
//	set -a; . ./.env; set +a
//	go run ./cmd/s3cors                 # print current CORS rules
//	go run ./cmd/s3cors -apply          # add/replace ONLY the "masinbaz-uploads" rule, keep all others
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/s3/types"
	"github.com/aws/smithy-go"
)

const ruleID = "masinbaz-uploads"

func main() {
	apply := flag.Bool("apply", false, "merge the masinbaz upload rule into the bucket CORS")
	origins := flag.String("origins", "https://masinbaz.az,https://muherrik.myteslahubs.com,http://localhost:5173,http://localhost:5176", "comma-separated allowed origins")
	flag.Parse()

	ctx := context.Background()
	bucket := os.Getenv("S3_BUCKET")
	cfg, err := config.LoadDefaultConfig(ctx, config.WithRegion(os.Getenv("AWS_REGION")))
	must(err)
	c := s3.NewFromConfig(cfg, func(o *s3.Options) { o.UsePathStyle = true })

	var rules []types.CORSRule
	out, err := c.GetBucketCors(ctx, &s3.GetBucketCorsInput{Bucket: aws.String(bucket)})
	var ae smithy.APIError
	switch {
	case err == nil:
		rules = out.CORSRules
	case errors.As(err, &ae) && ae.ErrorCode() == "NoSuchCORSConfiguration":
	default:
		must(err)
	}
	fmt.Printf("current CORS rules on %s: %d\n", bucket, len(rules))
	dump(rules)
	if !*apply {
		return
	}

	kept := rules[:0]
	for _, r := range rules {
		if aws.ToString(r.ID) != ruleID {
			kept = append(kept, r)
		}
	}
	kept = append(kept, types.CORSRule{
		ID:             aws.String(ruleID),
		AllowedOrigins: strings.Split(*origins, ","),
		AllowedMethods: []string{"POST"},
		AllowedHeaders: []string{"*"},
		MaxAgeSeconds:  aws.Int32(3000),
	})
	_, err = c.PutBucketCors(ctx, &s3.PutBucketCorsInput{Bucket: aws.String(bucket), CORSConfiguration: &types.CORSConfiguration{CORSRules: kept}})
	must(err)
	fmt.Println("applied; new rules:")
	dump(kept)
}

func dump(v any) { b, _ := json.MarshalIndent(v, "", "  "); fmt.Println(string(b)) }

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}
